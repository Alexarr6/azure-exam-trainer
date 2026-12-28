from pathlib import Path
import os
import sys
import pymupdf
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import study


def image(text="Fjord     15\nPlateau     26", height=110):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=340, height=height)
        page.insert_text((20, 32), text, fontsize=14)
        return page.get_pixmap(matrix=pymupdf.Matrix(2, 2)).tobytes()


def paper(tmp_path, pages):
    path = tmp_path / "field-notes.pdf"
    with pymupdf.open() as pdf:
        for lines in pages:
            page = pdf.new_page(width=430, height=640)
            for y, item in lines:
                if isinstance(item, bytes):
                    page.insert_image(pymupdf.Rect(30, y, 370, y + 110), stream=item)
                else:
                    page.insert_text((30, y), item, fontsize=11)
        pdf.save(path)
    return path


def parse(path):
    return study.parse(str(path))["questions"]


def reasons(q):
    return {reason["code"] for reason in q["confidenceReasons"]}


@pytest.mark.parametrize(
    "line", ["Source: Brook", "source", "Sources: Bench A and B", "Fuente: Arroyo"]
)
def test_source_field_is_part_of_prompt_before_choices(tmp_path, line):
    path = paper(
        tmp_path,
        [
            [
                (40, "Question 18\nObservations\n" + line + "\nWhich water is cold?"),
                (130, "A. Snow\nB. Steam\nAnswer: A\nSource: https://example.org/glaciers"),
            ]
        ],
    )
    [q] = parse(path)
    assert line in q["questionText"]
    assert q["finalAnswer"] == "A" and not q["needsReview"]
    assert q["references"] == ["https://example.org/glaciers"]


def test_context_ends_before_answers_and_full_page_stays_available(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (40, "Question 16\nUse the following table to compare the values."),
                (85, image()),
                (220, "Which area has a higher mean?"),
                (254, "A. Fjord\nB. Plateau"),
                (325, "Answer: B\nExplanation: SECRET_KEY"),
            ]
        ],
    )
    [q] = parse(path)
    assert not q["needsReview"] and q["finalAnswer"] == "B"
    assert "context-attached" in reasons(q)
    [clip] = q["regions"]
    assert clip["page"] == 1 and clip["top"] < 85 and 220 < clip["bottom"] < 254
    data = study.preview(str(path), 1, clip["top"], clip["bottom"])
    assert data.startswith(b"\xff\xd8") and len(data) < len(study.preview(str(path), 1))


def test_missing_image_or_image_below_solution_does_not_clear_visual_warning(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (48, "Q1. Use the following diagram. Which?\nA. East\nB. North\nAnswer: B"),
                (150, image()),
            ]
        ],
    )
    [q] = parse(path)
    assert q["needsReview"] and "visual-context" in reasons(q)
    assert not q.get("regions")


def test_cross_page_context_and_incomplete_option_sets(tmp_path):
    path = paper(
        tmp_path,
        [
            [(480, "Q.1\nUse the following table."), (506, image())],
            [
                (66, "Which one?"),
                (105, "A. Lake\nB. Ocean\nAnswer: A"),
                (245, "Question 2\nSelect two using the following table."),
                (280, image()),
                (420, "A. Aster\nB. Rose\nC. Pine\nAnswer: B"),
            ],
        ],
    )
    a, b = parse(path)
    assert len(a["regions"]) == 2 and not a["needsReview"]
    assert b["needsReview"] and "selection-count" in reasons(b)


def test_interactive_and_shared_questions_never_auto_scored_by_presence_of_image(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (44, "Question 1\nDRAG AND DROP\nArrange the colors."),
                (90, image()),
                (215, "Answer:"),
                (246, image("Solution table")),
                (385, "Question 2\nCase study. Use the following table."),
                (424, image()),
                (562, "A. Birch\nB. Pine\nAnswer: A"),
            ]
        ],
    )
    first, second = parse(path)
    assert first["needsReview"] and first["regions"]
    assert first["regions"][0]["bottom"] < 215
    assert second["needsReview"] and "case-context" in reasons(second)


def test_context_window_must_not_include_solution_earlier_on_the_page(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (43, "Question 1\nWhat color?\nA. Blue\nB. Red\nAnswer: A"),
                (167, "Question 2\nRead the following table."),
                (210, image()),
                (387, "How many groups?\nA. Six\nB. Three\nAnswer: B"),
            ]
        ],
    )
    first, second = parse(path)
    assert not first.get("regions") and not second["needsReview"]
    assert second["regions"][0]["top"] > 145


def test_preview_rejects_bad_coordinates(tmp_path):
    path = paper(tmp_path, [[(32, "Hello")]])
    for start, end in ((-1, 4), (0, 660), (30, 12), (float("nan"), 30)):
        with pytest.raises(ValueError):
            study.preview(str(path), 1, start, end)


@pytest.mark.skipif(not os.getenv("TESSDATA_PREFIX"), reason="Local OCR data required")
def test_region_ocr_carries_native_key_but_requires_corroboration(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (42, "Question 1"),
                (75, "Which flower is red?"),
                (106, image("A. Rose\nB. Snowdrop")),
                (232, "Answer: A"),
            ]
        ],
    )
    [q] = parse(path)
    assert [o["label"] for o in q["options"]] == ["A", "B"]
    assert q["finalAnswer"] == "A" and q["needsReview"]
    assert "region-ocr" in reasons(q)


def test_dont_infer_answers_from_illustrations_and_box_labels(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (46, "Pregunta 7\nConsulta la siguiente imagen."),
                (70, image("A. Green\nB. White")),
                (220, "Respuesta: A"),
            ]
        ],
    )
    [q] = parse(path)
    assert q["needsReview"] and not q["options"]


def test_vector_table_between_header_and_answer_has_a_crop(tmp_path):
    path = tmp_path / "garden.pdf"
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((30, 55), "Pregunta 2. Usa la tabla para comparar las flores.")
        for row in range(2):
            for col in range(2):
                x, y = 35 + 120 * col, 80 + 30 * row
                page.draw_rect((x, y, x + 120, y + 30))
                page.insert_text((x + 4, y + 14), str(row + col))
        page.insert_text((33, 185), "¿Cuántas hay?\nA. Tres\nB. Cuatro\nRespuesta: B")
        pdf.save(path)
    [q] = parse(path)
    assert not q["needsReview"] and q["regions"]


def test_visual_exercise_with_solution_text_stays_in_review(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (35, "Question 7\nUse the table below."),
                (80, image()),
                (229, "Does the answer: B apply?\nA. True\nB. False\nAnswer: A"),
            ]
        ],
    )
    [q] = parse(path)
    assert q["needsReview"] and not q.get("regions")


def test_unannounced_photo_with_values_is_shown_before_scoring(tmp_path):
    path = paper(
        tmp_path,
        [
            [
                (40, "Question 6\nCompare both groups."),
                (90, image()),
                (220, "Which has a larger count?\nA. Fjord\nB. Plateau\nAnswer: B"),
            ]
        ],
    )
    [q] = parse(path)
    assert "context-attached" in reasons(q)
    assert q["regions"][0]["bottom"] < 237


def test_a_decorative_logo_is_not_a_substitute_for_an_exhibit(tmp_path):
    path = tmp_path / "alpine.pdf"
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=620, height=820)
        page.insert_text((32, 45), "Q13\nUse the following diagram to select a route.")
        page.insert_image(pymupdf.Rect(460, 92, 544, 120), stream=image())
        page.insert_text((32, 180), "A. Summit\nB. Gorge\nAnswer: A")
        pdf.save(path)
    [q] = parse(path)
    assert q["needsReview"] and "visual-context" in reasons(q)


def test_multiple_columns_of_independent_questions_are_kept_separate(tmp_path):
    path = tmp_path / "two-columns.pdf"
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=640, height=820)
        for column, left in enumerate([32, 345]):
            for offset, top in enumerate([100, 440]):
                n = column * 2 + offset + 1
                key = "ABBA"[n - 1]
                page.insert_text(
                    (left, top),
                    f"Question {n}\nWhich sound matches sample {n}?\n"
                    f"A. First {n}\nB. Second {n}\nAnswer: {key}",
                )
        pdf.save(path)
    questions = parse(path)
    assert len(questions) == 4
    for i, q in enumerate(questions, 1):
        assert q["questionText"] == f"Which sound matches sample {i}?"
        assert q["finalAnswer"] == "ABBA"[i - 1]
        assert [o["text"] for o in q["options"]] == [f"First {i}", f"Second {i}"]
        assert not q["needsReview"]


def test_recurring_directions_and_facts_survive_page_boundaries(tmp_path):
    pages = []
    for i in range(1, 5):
        pages.extend(
            [
                [(580, f"Question {i}"), (612, "Choose the smallest positive answer.")],
                [
                    (26, f"The north shelf has {i} jars."),
                    (90, "Which jar matches?"),
                    (155, "A. Small\nB. Medium\nAnswer: A"),
                ],
            ]
        )
    questions = parse(paper(tmp_path, pages))
    assert len(questions) == 4
    for i, q in enumerate(questions, 1):
        assert "Choose the smallest positive answer." in q["questionText"]
        assert f"north shelf has {i} jars." in q["questionText"]


def test_repeated_footer_url_is_not_an_embedded_question(tmp_path):
    pages = []
    for i in range(1, 4):
        pages.extend(
            [
                [
                    (160, f"Question {i}"),
                    (210, "Find the missing word."),
                    (629, "https://catalog.example.org/pages?"),
                ],
                [(68, "Which item?"), (112, "A. Sky\nB. Forest\nAnswer: A")],
            ]
        )
    questions = parse(paper(tmp_path, pages))
    assert len(questions) == 3
    assert all("https://" not in q["questionText"] for q in questions)


def test_long_document_title_in_the_same_position_is_not_part_of_the_question(tmp_path):
    title = "Guide to the summer field course for beginning students from all regions"
    pages = []
    for i in range(1, 4):
        pages.extend(
            [
                [(16, title), (200, f"Question {i}"), (237, "Read the map.")],
                [(16, title), (102, "Which way?"), (142, "A. West\nB. East\nAnswer: B")],
            ]
        )
    questions = parse(paper(tmp_path, pages))
    assert len(questions) == 3
    assert all("field course" not in q["questionText"] for q in questions)


def test_preview_reconciles_serialized_page_edges_without_permitting_overflow(tmp_path):
    path = paper(tmp_path, [[(32, "Date: Friday")]])
    result = study.preview(str(path), 1)
    assert study.preview(str(path), 1, 0, 640 + 5e-13, 0, 430 + 5e-13) == result
    for width, height in ((431, 640), (430, 640.000001), (430.000001, 640), (430, float("inf"))):
        with pytest.raises(ValueError):
            study.preview(str(path), 1, 0, height, 0, width)
