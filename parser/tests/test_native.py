from __future__ import annotations

import os
from pathlib import Path
import sys

import pymupdf
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from graphics.native import describe, read_form
from graphics.cards import cards
from graphics.grid import matrix
from graphics.menu import menus
from graphics.raster import Raster
from test_graphics import board, lists, sheet
from test_study_regions import image, paper

ocr = pytest.mark.skipif(not os.getenv("TESSDATA_PREFIX"), reason="Local OCR data unavailable")


@ocr
@pytest.mark.parametrize("scale", [1, 1.5])
def test_native_grid_reads_real_headers_and_keeps_each_statement(scale):
    blank = Raster(sheet(scale=scale))
    layout = read_form(blank, matrix(blank, None), "")
    assert layout["kind"] == "grid"
    assert layout["choices"] == [["High", "Low"]]
    assert len(layout["rows"]) == 3
    assert "ferry" in layout["rows"][0]
    assert "storm" in layout["rows"][1]
    assert "tickets" in layout["rows"][2]


@ocr
def test_lists_keep_different_words_for_each_field():
    blank = Raster(lists(lengths=(2, 4)))
    layout = read_form(blank, menus(blank, None), "")
    assert layout["kind"] == "menu"
    assert layout["rows"] == ["Category 1", "Category 2"]
    assert layout["choices"] == [["Tundra", "Wetland"], ["Tundra", "Wetland", "Forest", "Ocean"]]


@ocr
def test_card_reader_separates_draggable_choices_and_destinations():
    blank = Raster(board())
    layout = read_form(blank, cards(blank, None, "Place in order."), "")
    assert layout["kind"] == "sequence"
    assert layout["choices"] == [["Pluto", "Iceland", "The Atlantic Ocean", "North"]]
    assert len(layout["rows"]) == 3


@ocr
def test_extracts_only_the_image_table_without_repeating_the_surrounding_prompt(tmp_path):
    path = paper(tmp_path, [[(30, "Compare the rows."), (65, image()), (200, "Which is taller?")]])
    with pymupdf.open(path) as pdf:
        result = describe(pdf, {"windows": [{"page": 1, "top": 8, "bottom": 209}]})
    assert result["tables"] == [[["Fjord", "15"], ["Plateau", "26"]]]
    assert result["remaining"] == []


def test_a_failed_or_disabled_ocr_never_makes_an_empty_set_look_answerable(monkeypatch):
    monkeypatch.delenv("TESSDATA_PREFIX", raising=False)
    blank = Raster(sheet())
    assert read_form(blank, matrix(blank, None), "") is None


@ocr
def test_old_entry_recovers_the_blank_only_after_a_unique_prompt_match(tmp_path):
    prompt = "HOTSPOT - Choose a column for every observation."
    path = paper(
        tmp_path,
        [
            [(510, "Question 16\n" + prompt)],
            [(60, "The description continues."), (96, image("Map of the route"))],
            [(100, "Additional observations."), (160, image())],
            [(20, sheet().tobytes()), (160, "Answer:"), (196, image("Confidential solution text"))],
        ],
    )
    with pymupdf.open(path) as pdf:
        result = describe(pdf, {"sourcePage": 1, "prompt": prompt})
    assert result["formPage"] == 4
    assert result["referencePages"] == [2]
    assert result["tables"] == [[["Fjord", "15"], ["Plateau", "26"]]]
    assert result["form"]["kind"] == "grid"
    assert result["form"]["choices"] == [["High", "Low"]]
    assert "keys" not in result["form"] and "Confidential" not in str(result)


@pytest.mark.parametrize("barrier", ["Question 17", "Explanation:", "Answer:", "Pregunta 9"])
def test_another_items_answer_area_is_never_reused(tmp_path, barrier):
    prompt = "HOTSPOT - Choose a column for every observation."
    path = paper(
        tmp_path,
        [
            [(510, "Question 16\n" + prompt)],
            [(30, barrier), (100, sheet().tobytes()), (320, "Answer:")],
        ],
    )
    with pymupdf.open(path) as pdf:
        assert "form" not in describe(pdf, {"sourcePage": 1, "prompt": prompt})


@pytest.mark.parametrize("same", [True, False])
def test_unmatched_and_ambiguous_stems_cannot_pick_another_exercise(tmp_path, same):
    prompt = "HOTSPOT - Choose a column for every observation."
    path = paper(
        tmp_path,
        [
            [(45, "Question 7\n" + prompt), (260, "Question 11\n" + prompt)],
            [(100, sheet().tobytes()), (320, "Answer:")],
        ],
    )
    with pymupdf.open(path) as pdf:
        text = prompt if same else "HOTSPOT - Choose an element from the landscape."
        assert "form" not in describe(pdf, {"sourcePage": 1, "prompt": text})


@ocr
def test_image_only_entry_recovers_ungraded_native_controls(tmp_path):
    blank = Raster(sheet(scale=1.5))
    form = read_form(blank, {"kind": "image", "slots": []}, "HOTSPOT")
    assert form["kind"] == "grid"
    assert len(form["rows"]) == 3 and "keys" not in form


def _grid_page(tmp_path, rows, *, interactive=False, ruled=True):
    path = tmp_path / "geometry.pdf"
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        prompt = (
            "HOTSPOT - Select a column for each statement."
            if interactive
            else "Use the following table to compare the values."
        )
        page.insert_text((32, 42), "Question 4\n" + prompt)
        for i, row in enumerate(rows):
            for j, text in enumerate(row):
                x, y = 32 + j * 144, 90 + i * 36
                if ruled:
                    page.draw_rect((x, y, x + 144, y + 36))
                if text:
                    page.insert_text((x + 4, y + 22), text)
        if not interactive:
            page.insert_text((32, 305), "Which is higher?\nA. Pine\nB. Oak")
        page.insert_text((32, 370), "Answer:" if interactive else "Answer: B")
        page.insert_text((32, 412), "Hidden material")
        pdf.save(path)
    return path


@pytest.mark.parametrize("ruled", [True, False])
def test_native_text_tables_stay_rectangular_without_ocr(tmp_path, monkeypatch, ruled):
    import study

    monkeypatch.delenv("TESSDATA_PREFIX", raising=False)
    rows = [["Tree", "Average height"], ["Pine", "15 m"], ["Oak", "28 m"]]
    path = _grid_page(tmp_path, rows, ruled=ruled)
    [q] = study.parse(str(path))["questions"]
    with pymupdf.open(path) as pdf:
        result = describe(pdf, {"prompt": q["questionText"], "windows": q["regions"]})
    assert result["tables"] == [rows]
    assert not result["remaining"]
    assert "Hidden" not in str(result)


def test_native_vector_grid_has_controls_but_no_inferred_answer(tmp_path, monkeypatch):
    import study

    monkeypatch.delenv("TESSDATA_PREFIX", raising=False)
    rows = [
        ["Observation", "True", "False"],
        ["The road is closed", "", ""],
        ["It is raining", "", ""],
    ]
    path = _grid_page(tmp_path, rows, interactive=True)
    [q] = study.parse(str(path))["questions"]
    assert q["needsReview"] and not q["finalAnswer"]
    with pymupdf.open(path) as pdf:
        data = describe(
            pdf, {"prompt": q["questionText"], "windows": q["regions"], "sourcePage": 1}
        )
    assert data["form"] == {
        "kind": "grid",
        "rows": ["The road is closed", "It is raining"],
        "choices": [["True", "False"]],
    }
    assert not data["tables"] and not data["remaining"]


def test_partial_vector_table_is_not_rewritten_as_a_complete_one(tmp_path):
    path = _grid_page(tmp_path, [["Animal", "Habitat"], ["Wolf", ""], ["Whale", "Sea"]])
    with pymupdf.open(path) as pdf:
        data = describe(pdf, {"windows": [{"page": 1, "top": 42, "bottom": 280}]})
    assert not data["tables"] and data["remaining"] == [1]


def _ruled_image():
    with pymupdf.open() as small:
        page = small.new_page(width=340, height=110)
        for i, row in enumerate([["Hill", "Depth"], ["Pine", "Low"], ["Lake", "High"]]):
            for j, value in enumerate(row):
                x, y = 4 + j * 166, 4 + i * 34
                page.draw_rect((x, y, x + 166, y + 34))
                page.insert_text((x + 10, y + 23), value, fontsize=14)
        return page.get_pixmap(matrix=pymupdf.Matrix(2, 2)).tobytes()


@ocr
def test_separate_embedded_tables_on_one_page_keep_their_own_rows(tmp_path):
    path = paper(
        tmp_path, [[(40, _ruled_image()), (185, image()), (365, image("Different diagram"))]]
    )
    with pymupdf.open(path) as pdf:
        first = describe(pdf, {"windows": [{"page": 1, "top": 35, "bottom": 298}]})
        both = describe(pdf, {"windows": [{"page": 1, "top": 35, "bottom": 510}]})
    assert first["tables"] == [
        [["Hill", "Depth"], ["Pine", "Low"], ["Lake", "High"]],
        [["Fjord", "15"], ["Plateau", "26"]],
    ]
    assert first["remaining"] == []
    assert first["tables"] == both["tables"] and both["remaining"] == [1]


def test_inline_fields_replace_arrows_without_repeating_the_options():
    from graphics.raster import Box
    from graphics.rehearsal import menu_context

    words = [
        [
            (14, 25, 48, 38, "Choose"),
            (110, 25, 121, 38, "v"),
            (144, 25, 165, 38, "from"),
            (215, 25, 225, 38, "v"),
        ],
        [(62, 50, 93, 64, "North"), (191, 50, 210, 64, "Lake")],
        [(62, 70, 93, 80, "South"), (191, 70, 210, 80, "Hill")],
    ]
    text = menu_context(words, [Box(54, 39, 124, 96), Box(180, 39, 236, 96)], ["Choose", "from"])
    assert text.strip() == "Choose [[1]] from [[2]]"
    assert not menu_context(words, [Box(54, 39, 124, 96)], ["Choose"])


@ocr
def test_unruled_numbers_preserve_small_digits_in_distinct_fields():
    from graphics.rehearsal import _loose_lists

    with pymupdf.open() as pdf:
        page = pdf.new_page(width=400, height=320)
        for top, caption, entries in (
            (10, "Wind", ["0", "1", "2", "3"]),
            (168, "Rain", ["1", "4", "5", "8"]),
        ):
            page.draw_rect((289, top, 380, top + 140), color=(0.89, 0.89, 0.91))
            page.insert_text((32, top + 18), caption, fontsize=15)
            for i, text in enumerate(entries):
                page.insert_text(
                    (300, top + 46 + 26 * i), text, fontsize=15, color=(0.32, 0.32, 0.32)
                )
        im = Raster(page.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)))
        result = _loose_lists(im)
        assert result["rows"] == ["Wind", "Rain"]
        assert result["choices"] == [["0", "1", "2", "3"], ["1", "4", "5", "8"]]


@ocr
def test_checkbox_groups_offer_independent_labels_and_never_treat_a_tick_as_a_key():
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=450, height=185)
        for group, (label, items) in enumerate(
            [("Seasons", ["Autumn", "Spring", "Winter"]), ("Terrain", ["Ocean", "Hill"])]
        ):
            y = 44 + group * 80
            page.insert_text((18, y - 6), label, fontsize=12)
            for i, text in enumerate(items):
                left = 18 + 130 * i
                page.draw_rect((left, y, left + 15, y + 15), width=1.3)
                page.insert_text((left + 21, y + 12), text, fontsize=12)
                if i == 1:
                    page.draw_line((left + 3, y + 3), (left + 10, y + 10))
        blank = Raster(page.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5)))
        result = read_form(blank, {"kind": "image", "slots": []}, "Choose all that apply.")
        assert result["kind"] == "checks"
        assert result["rows"] == ["Seasons", "Terrain"]
        assert result["choices"] == [["Autumn", "Spring", "Winter"], ["Ocean", "Hill"]]
        assert "keys" not in result


def test_a_dropdown_arrow_is_not_a_label():
    from graphics.rehearsal import _bands
    from graphics.raster import Box

    with pymupdf.open() as pdf:
        page = pdf.new_page(width=108, height=203)
        page.draw_rect((4, 4, 104, 199))
        for y in (43, 82, 121, 160):
            page.draw_line((4, y), (104, y))
        page.draw_line((58, 4), (58, 43), width=1.5)
        page.draw_polyline([(65, 9), (81, 34), (98, 9)], fill=(0, 0, 0))
        for i in range(4):
            page.insert_text((19, 69 + 39 * i), str(i + 3), fontsize=18)
        blank = Raster(page.get_pixmap())
        cells = _bands(blank, Box(4, 4, 105, 200))
        assert len(cells) == 4 and cells[0].top > 43


@pytest.mark.parametrize(
    "diagram,extra_text,expected", [(False, False, []), (True, False, [1]), (False, True, [1])]
)
def test_backing_scan_only_disappears_when_all_visible_content_is_represented(
    diagram, extra_text, expected
):
    prompt = "HOTSPOT - Pick the object on the map."
    with pymupdf.open() as background, pymupdf.open() as pdf:
        layer = background.new_page(width=400, height=560)
        if diagram:
            layer.draw_circle((170, 165), 40, color=(0.80, 0.8, 0.8), width=4)
        page = pdf.new_page(width=400, height=560)
        page.draw_rect(page.rect, color=None, fill=(1, 1, 1))
        page.insert_image(page.rect, pixmap=layer.get_pixmap())
        page.insert_text((32, 68), prompt)
        if extra_text:
            page.insert_text((32, 90), "The north star means the bank is closed.")
        data = describe(pdf, {"prompt": prompt, "windows": [{"page": 1, "top": 47, "bottom": 308}]})
        assert data["remaining"] == expected


def test_settings_with_separate_disclosure_icons_are_not_a_single_dropdown():
    from graphics.rehearsal import _action_rows

    words = []
    for i, caption in enumerate(["Places", "Locale", "Time zone", "Calendar"]):
        y = 60 * i + 12
        words.append([(12, y, 92, y + 16, caption)])
        icon = (285, y + 7, 293, y + 24, ">")
        if i % 2:
            words.append([icon])
        else:
            words[-1].append(icon)
        words.append([(12, y + 30, 128, y + 42, "No value selected")])
    prompt = "Which two settings should you select?"
    fields = _action_rows(words, 314, prompt)
    assert fields["choices"] == [["Places", "Locale", "Time zone", "Calendar"]]
    assert fields["kind"] == "checks" and "keys" not in fields
    assert _action_rows(words, 314, "Select the correct list item.") is None
    ordinary = [[w for w in row if w[4] != ">"] for row in words]
    assert _action_rows([row for row in ordinary if row], 314, prompt) is None


@ocr
def test_ungraded_lists_keep_the_entire_left_label_and_skip_dropdown_icons():
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=450, height=270)
        for field, title in enumerate(["Rainy mornings", "Sunny afternoons"]):
            top = 12 + field * 127
            page.insert_text((12, top + 18), title, fontsize=15)
            page.draw_rect((331, top, 420, top + 112))
            page.draw_line((380, top), (380, top + 28), width=1.5)
            page.draw_polyline([(385, top + 6), (399, top + 22), (414, top + 6)], fill=(0, 0, 0))
            for i, text in enumerate(["3", "4", "5"]):
                y = top + 28 * (i + 1)
                page.draw_line((331, y), (420, y))
                page.insert_text((342, y + 21), text, fontsize=16)
        im = Raster(page.get_pixmap(matrix=pymupdf.Matrix(1.25, 1.25)))
        form = read_form(im, {"kind": "image", "slots": []}, "HOTSPOT - Pick the number of days.")
        assert form["kind"] == "menu"
        assert form["rows"] == ["Rainy mornings", "Sunny afternoons"]
        assert form["choices"] == [["3", "4", "5"]] * 2
