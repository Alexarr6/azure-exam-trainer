from pathlib import Path
import sys

import pymupdf
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from graphics.cards import cards
import study
from graphics.grid import matrix
from graphics.menu import menus
from graphics.raster import Raster

STATEMENTS = [
    "The ferry is ready.",
    "A storm is forecast.",
    "Both tickets are valid.",
    "The gate closes at noon.",
]
COLUMNS = ["High", "Low", "Unknown"]
TINT = (0.72, 0.86, 0.70)


def sheet(
    keys=(), *, rows=3, cols=2, scale=1, names=None, tint=TINT, shift=0, filled=False, offset=0
):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=470 + shift, height=100 + rows * 45 + offset)
        for col in range(cols):
            x = 247 + col * 84 + shift
            title = COLUMNS[col]
            page.insert_text((x - len(title) * 3.2, 38 + offset), title, fontsize=12)
        for i, statement in enumerate((names or STATEMENTS)[:rows]):
            y = 80 + i * 45 + offset
            page.insert_text((20 + shift, y + 4), statement, fontsize=12)
            for col in range(cols):
                x = 247 + col * 84 + shift
                if i < len(keys) and col in keys[i]:
                    if not filled:
                        page.draw_rect((x - 13, y - 13, x + 13, y + 13), color=None, fill=tint)
                    else:
                        page.draw_circle((x, y), 4, color=(0, 0, 0), fill=(0, 0, 0))
                page.draw_circle((x, y), 7, color=(0, 0, 0), width=1.2)
        return page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))


@pytest.mark.parametrize(
    "scale,tint,filled",
    [
        (1, TINT, False),
        (1.6, (1, 0.94, 0.5), False),
        (2, (0.68, 0.82, 0.99), False),
        (1, TINT, True),
    ],
)
def test_matrix_does_not_depend_on_color_or_image_resolution(scale, tint, filled):
    left = Raster(sheet(rows=4, cols=3, scale=scale))
    right = Raster(
        sheet(
            [[2], [2], [0], [1]],
            rows=4,
            cols=3,
            scale=scale,
            tint=tint,
            shift=21,
            offset=5,
            filled=filled,
        )
    )
    result = matrix(left, right)
    assert result and result["kind"] == "grid"
    assert result["keys"] == [2, 2, 0, 1]
    assert len(result["slots"]) == 4
    assert all(len(line) == 3 for line in result["slots"])
    assert all(0 <= v <= 1 for line in result["slots"] for box in line for v in box)


def test_matrix_with_different_padding_and_scales():
    result = matrix(Raster(sheet(scale=2)), Raster(sheet([[0], [1], [0]], shift=18, offset=17)))
    assert result["keys"] == [0, 1, 0]


@pytest.mark.parametrize(
    "variant", ["no-key", "two-marks", "row-gap", "new-rows", "switched", "columns", "no-color"]
)
def test_matrix_requires_every_statement_to_have_one_unambiguous_mark(variant):
    params = dict(keys=[[0], [1], [1]])
    if variant == "two-marks":
        params["keys"] = [[0], [1, 0], [1]]
    if variant == "row-gap":
        params["keys"] = [[0], [], [1]]
    if variant == "new-rows":
        params["rows"] = 4
    if variant == "switched":
        params["names"] = list(reversed(STATEMENTS[:3]))
    if variant == "columns":
        params["cols"] = 3
    if variant == "no-color":
        params["tint"] = (0.9, 0.9, 0.9)
    target = None if variant == "no-key" else Raster(sheet(**params))
    assert not matrix(Raster(sheet()), target)["keys"]


def test_a_preselected_control_is_never_an_empty_exercise():
    assert not matrix(Raster(sheet([[0]])), Raster(sheet([[0], [1], [0]])))


def lists(keys=(), *, lengths=(4, 3), scale=1, shift=0, variant=False, filled=False):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=480 + shift, height=380)
        choices = ["Tundra", "Wetland", "Forest", "Ocean", "Desert"]
        if variant:
            choices[0] = "South Atlantic"
        y = 52
        for i, count in enumerate(lengths):
            x = 170 + shift
            page.insert_text((32, y - 9), f"Category {i + 1}", fontsize=13)
            page.draw_rect((x, y - 27, x + 250, y), color=None, fill=(0.88, 0.88, 0.88))
            for j, text in enumerate(choices[:count]):
                r = (x, y, x + 250, y + 22)
                chosen = i < len(keys) and j in keys[i]
                page.draw_rect(
                    r, color=(0.2, 0.2, 0.2), fill=(0.65, 0.9, 1) if filled and chosen else None
                )
                page.insert_text((x + 8, y + 16), text, fontsize=14)
                y += 22
            if not filled and i < len(keys):
                for key in keys[i]:
                    top = y - (count - key) * 22
                    page.draw_rect((x, top, x + 250, top + 22), color=(0.9, 0.1, 0.2), width=2)
            y += 70
        return page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))


@pytest.mark.parametrize("filled,scale", [(False, 1), (True, 1.5)])
def test_menu_reconstructs_variable_list_lengths(filled, scale):
    result = menus(
        Raster(lists(scale=scale)), Raster(lists([[3], [1]], filled=filled, scale=scale, shift=11))
    )
    assert result and result["kind"] == "menu"
    assert result["keys"] == [3, 1]
    assert [len(row) for row in result["slots"]] == [4, 3]


@pytest.mark.parametrize(
    "params",
    [
        dict(keys=[[1]]),
        dict(keys=[[2], [1, 2]]),
        dict(keys=[[0], [0]], variant=True),
        dict(keys=[[1], [1]], lengths=(3, 3)),
        dict(),
    ],
)
def test_menu_rejects_mismatched_lists_or_keys(params):
    assert menus(Raster(lists()), Raster(lists(**params)))["keys"] == []


def board(keys=(), *, slots=3, duplicate=False):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=540, height=340)
        options = ["Pluto", "Iceland", "The Atlantic Ocean", "Iceland" if duplicate else "North"]

        def token(side, i, name):
            x = 22 + side * 260
            y = 40 + i * 65
            page.draw_rect((x, y, x + 220, y + 54), color=(0.12, 0.42, 0.85), width=2)
            if name:
                page.insert_text((x + 15, y + 32), name, fontsize=15)

        for i, name in enumerate(options):
            token(0, i, name)
        for i in range(max(slots, len(keys))):
            token(1, i, options[keys[i]] if i < len(keys) else None)
        return page.get_pixmap()


def test_cards_match_with_repeated_placements_and_sequence():
    left = Raster(board())
    match = cards(left, Raster(board([2, 0, 2])), "Match locations.")
    assert match["keys"] == [2, 0, 2] and match["kind"] == "match"
    sequence = cards(left, Raster(board([3, 1, 2])), "Arrange in order.")
    assert sequence["keys"] == [3, 1, 2] and sequence["kind"] == "sequence"
    assert not cards(left, Raster(board([2, 1, 2])), "Put in order.")["keys"]


def test_cards_do_not_create_empty_destinations_without_an_explicit_count_or_order():
    left = Raster(board(slots=0))
    right = Raster(board([3, 1], slots=0))
    selection = cards(left, right, "Which two are suitable?")
    assert selection["kind"] == "subset" and selection["keys"] == [3, 1]
    assert not cards(left, right, "Which three are suitable?")
    assert not cards(left, right, "Select all that apply.")


def test_cards_do_not_guess_duplicate_labels_or_partial_keys():
    assert not cards(
        Raster(board(duplicate=True)), Raster(board([1, 0, 2], duplicate=True)), "Match them."
    )["keys"]
    assert not cards(Raster(board()), Raster(board([1, 0])), "Match them.")["keys"]


def make_exercise(
    path, blank, solution, prompt, *, other_page=False, include_label=True, next_prompt=False
):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=660, height=900)
        page.insert_text((32, 55), f"Question 13\n{prompt}", fontsize=14)
        page.insert_image(pymupdf.Rect(52, 115, 52 + blank.width, 115 + blank.height), pixmap=blank)
        if include_label:
            page.insert_text((32, 130 + blank.height), "Answer:", fontsize=12)
        top = 149 + blank.height
        if other_page:
            page = pdf.new_page(width=660, height=900)
            top = 26
        if next_prompt:
            page.insert_text((32, top), "Question 14\nUse the following diagram.", fontsize=12)
            top += 60
        page.insert_image(
            pymupdf.Rect(64, top, 64 + solution.width, top + solution.height), pixmap=solution
        )
        if next_prompt:
            page.insert_text(
                (32, top + solution.height + 26), "A. North\nB. South\nAnswer: A", fontsize=12
            )
        pdf.save(path)


@pytest.mark.parametrize("kind", ["grid", "menu", "placement"])
def test_pdf_binds_the_blank_and_solution_to_the_same_question(tmp_path, kind):
    if kind == "grid":
        left, right = sheet(), sheet([[0], [1], [1]])
        prompt = "HOTSPOT - Select one per statement."
        expected = "A,B,B"
    elif kind == "menu":
        left, right = lists(), lists([[2], [1]])
        prompt = "Use the drop-down lists in the answer area."
        expected = "C,B"
    else:
        left, right = board(), board([2, 0, 1])
        prompt = "DRAG AND DROP the cards in order."
        expected = "C,A,B"
    path = tmp_path / "independent.pdf"
    make_exercise(path, left, right, prompt, other_page=kind != "grid")
    q = study.parse(str(path))["questions"][0]
    assert not q["needsReview"] and q["finalAnswer"] == expected
    exercise = q["activity"]
    assert exercise["keys"] == [ord(c) - 65 for c in expected.split(",")]
    assert exercise["blank"]["page"] == 1
    assert exercise["solved"]["page"] == 1 + (kind != "grid")
    rect = exercise["blank"]
    data = study.preview(
        str(path), rect["page"], rect["top"], rect["bottom"], rect["left"], rect["right"]
    )
    assert data.startswith(b"\xff\xd8")


@pytest.mark.parametrize("kwargs", [{"include_label": False}, {"next_prompt": True}])
def test_never_take_a_solution_from_the_next_question_or_an_unlabeled_figure(tmp_path, kwargs):
    path = tmp_path / "control.pdf"
    make_exercise(path, sheet(), sheet([[1], [0], [0]]), "HOTSPOT - Choose a column.", **kwargs)
    q = study.parse(str(path))["questions"][0]
    assert q["needsReview"] and not q.get("activity", {}).get("keys")


def test_exact_answer_still_requires_shared_case_context(tmp_path):
    path = tmp_path / "control.pdf"
    make_exercise(path, sheet(), sheet([[1], [0], [0]]), "HOTSPOT - Case study. Read the report.")
    q = study.parse(str(path))["questions"][0]
    assert q["needsReview"] and not q["activity"]["keys"]


def compact_lists(keys=(), *, broken=False, extra=False, header=True, compression=False):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=565, height=386)
        for i, words in enumerate([["Blue", "Green", "Red"], ["Week", "Decade", "Month", "Year"]]):
            x = 132 - i * 36
            y = 52 + i * 161
            width = 186 + i * 110
            if header:
                page.draw_rect((x, y - 28, x + width, y), fill=(0.87,) * 3, color=(0.6,) * 3)
                page.draw_polyline(
                    [(x + width - 18, y - 19), (x + width - 4, y - 19), (x + width - 11, y - 8)],
                    color=(0,) * 3,
                    fill=(0,) * 3,
                )
            for j, word in enumerate(words):
                r = (x, y, x + width, y + 26)
                if i < len(keys) and j in keys[i]:
                    page.draw_rect(r, color=None, fill=(0.76, 0.92, 0.72))
                if j and not (i == 0 and broken):
                    page.draw_line(
                        (x, y), (x + width, y), color=(0.86 if i == 0 else 0.58,) * 3, width=1.6
                    )
                page.insert_text((x + 7, y + 18), word, fontsize=14)
                y += 26
            page.draw_rect((x, y - 26 * len(words), x + width, y), color=(0.15,) * 3, width=1.6)
        if extra:
            page.draw_rect((377, 81, 551, 103), color=None, fill=(1, 0.76, 0.55))
        pix = page.get_pixmap()
        return Raster(pymupdf.Pixmap(pix.tobytes("jpg", jpg_quality=84)) if compression else pix)


@pytest.mark.parametrize("compression", [True, False])
def test_keep_all_dropdowns_and_exclude_header_arrows(compression):
    result = menus(
        compact_lists(compression=compression), compact_lists([[2], [1]], compression=compression)
    )
    assert result and [len(row) for row in result["slots"]] == [3, 4]
    assert result["keys"] == [2, 1]


def test_an_extra_unexplained_highlight_disables_automatic_grading():
    result = menus(compact_lists(header=False), compact_lists([[2], [1]], header=False, extra=True))
    assert not result or not result["keys"]


def test_a_partial_list_is_not_a_complete_exercise():
    result = menus(compact_lists(broken=True), compact_lists([[2], [1]], broken=True))
    assert not result or not result["keys"]


def pale_deck(keys=(), *, omit_border=False):
    words = ["Morning", "Nightfall", "Autumn", "Daylight"]
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=620, height=340)
        for col, labels in enumerate([range(4), keys]):
            x = 24 + col * 295
            page.insert_text((x, 28), "Deck" if not col else "Parts", fontsize=14)
            for idx, token in enumerate(labels):
                y = 52 + 61 * idx
                if idx == 0 and col == 1:
                    if not omit_border:
                        page.draw_rect((x, y, x + 235, y + 47), color=(0.89,) * 3, width=1.6)
                else:
                    page.draw_rect((x, y, x + 235, y + 47), color=(0.44, 0.65, 0.82), width=1.8)
                page.insert_text((x + 8, y + 28), words[token], fontsize=14)
        return Raster(page.get_pixmap())


def test_complete_sequence_with_a_pale_first_card():
    source = pale_deck()
    solved = pale_deck([2, 0, 3, 1])
    result = cards(source, solved, "Arrange in order.")
    assert result and result["keys"] == [2, 0, 3, 1]


def test_a_missing_box_cannot_silently_drop_a_step():
    result = cards(pale_deck(), pale_deck([2, 0, 3, 1], omit_border=True), "Arrange in order.")
    assert not result or not result["keys"]


def test_printed_card_count_must_agree_with_the_complete_answer():
    result = cards(Raster(board()), Raster(board([2, 0, 3])), "Which four steps, in order?")
    assert not result or not result["keys"]


def tray(
    keys=(),
    *,
    compact=False,
    lose_source=False,
    shift=0,
    placeholders=False,
    swapped=False,
    omit_destinations=False,
    wrong_token=False,
    replace_first=False,
    strip=False,
):
    names = ["Peach", "Multigrain toast", "Fresh water", "Apple pie"]
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=(274 if strip else 660) + shift, height=320)

        def block(x, y, text):
            page.draw_rect((x, y, x + 212, y + 44), color=(0.42, 0.65, 0.82), width=2)
            if text:
                page.insert_text((x + 10, y + 28), text, fontsize=14)

        if not strip:
            for i, token in enumerate(names):
                label = None if (i in keys and lose_source) else token
                if i == 0 and replace_first:
                    label = "Cantaloupe"
                block(20 + shift, 42 + i * 60, label)
        if keys or not omit_destinations:
            for j in range(len(keys) or 3):
                y = 42 + j * 60
                if not compact:
                    day = ["Monday", "Wednesday", "Saturday"][2 - j if swapped else j]
                    page.insert_text((288 + shift, y + 30), day, fontsize=14)
                title = names[keys[j]] if keys else ("Dish" if placeholders else None)
                if keys and wrong_token and j == 1:
                    title = "Iced tea"
                block((32 if strip else 406) + shift, y, title)
        return Raster(page.get_pixmap())


def test_a_repeated_placeholder_is_not_a_completed_destination():
    raw = tray(placeholders=True)
    paired = cards(raw, tray([2, 0, 2]), "Drag each item to its day.")
    assert paired and paired["kind"] == "match" and paired["keys"] == [2, 0, 2]
    result = cards(raw, tray([2, 0, 2], swapped=True), "Drag each item to its day.")
    assert not result or not result["keys"]


def test_a_moved_source_may_disappear_but_other_labels_must_not_change():
    raw = tray()
    matched = cards(raw, tray([2, 1, 3], lose_source=True), "Match the labels.")
    assert matched and matched["keys"] == [2, 1, 3]
    for changes in [dict(replace_first=True), dict(wrong_token=True)]:
        result = cards(raw, tray([2, 1, 3], lose_source=True, **changes), "Match the labels.")
        assert not result or not result["keys"]


def test_justify_empty_space_from_the_source_column_instead_of_image_padding():
    raw = tray(omit_destinations=True, compact=True)
    paired = cards(raw, tray([0, 2, 1], shift=82, compact=True), "Arrange these three in order.")
    assert paired and paired["keys"] == [0, 2, 1]
    assert paired["slots"][0][0][0] == pytest.approx(406 / 660, abs=0.01)


def test_an_answer_only_column_requires_a_known_ordinal_frame():
    raw = tray(compact=True)
    strip = tray([1, 0, 2], strip=True, compact=True)
    paired = cards(raw, strip, "Which three should appear in sequence?")
    assert paired and paired["keys"] == [1, 0, 2]
    for request in ["Drag each item to its day.", "Which four should appear in sequence?"]:
        result = cards(raw, strip, request)
        assert not result or not result["keys"]


def test_do_not_interpret_purpose_as_an_ordered_sequence():
    result = cards(
        tray(omit_destinations=True, compact=True),
        tray([3, 1, 2], compact=True),
        "In order to prepare breakfast, choose three ingredients in any order.",
    )
    assert result and result["kind"] == "subset" and result["keys"] == [3, 1, 2]


def test_visual_similarity_can_only_supplement_unique_caption_agreement():
    from graphics.cards import _boxed_columns, _text
    from graphics.labels import reconcile

    source = tray()
    targets = tray([2, 0, 1])
    labels = [_text(source, b) for b in _boxed_columns(source)[0]]
    marks = [_text(targets, b) for b in _boxed_columns(targets)[1]]
    words = [
        "Peach",
        "Multigrain toast",
        "Fresh water",
        "Apple pie",
        "Fresh water",
        "Peach",
        "Multigrain toast",
    ]
    assert reconcile(labels, marks, [None, 0, 1], words) == [2, 0, 1]
    assert not reconcile(labels, marks, [None, 3, 1], words)
    assert not reconcile(labels, marks, [None, 0, 1], words[:4] + ["Peach"] + words[5:])
    assert not reconcile(labels, marks, [None, 0, 1], words[:4] + ["Salt water"] + words[5:])
    assert not reconcile(labels, marks, [None, 0, 1], words[:3] + ["Peach"] + words[4:])
    assert not reconcile(labels, marks, [None, 0, 1], words[:-1])


def test_caption_reader_obeys_the_shared_budget():
    from types import SimpleNamespace
    from graphics.cards import _boxed_columns
    from graphics.labels import captions

    image = tray()
    boxes = [(image, b) for b in _boxed_columns(image)[0]]
    for regions, pixels in [(0, 1_000_000), (1, 512)]:
        budget = SimpleNamespace(regions=regions, pixels=pixels)
        assert not captions(boxes, "unused", budget)
        assert budget.regions == regions and budget.pixels == pixels


def test_caption_ocr_keeps_each_label_in_its_own_slot():
    import os
    from types import SimpleNamespace
    from graphics.cards import _boxed_columns
    from graphics.labels import captions

    tessdata = os.getenv("TESSDATA_PREFIX")
    if not tessdata:
        pytest.skip("Optional OCR language packs are not configured")
    source = tray()
    solved = tray([2, 0, 1])
    boxes = [(source, b) for b in _boxed_columns(source)[0]] + [
        (solved, b) for b in _boxed_columns(solved)[1]
    ]
    budget = SimpleNamespace(regions=2, pixels=10_000_000)
    names = captions(boxes, tessdata, budget)
    assert len(names) == 7 and len(set(names)) == 4
    assert names[4:] == [names[2], names[0], names[1]]
    assert budget.regions == 1 and budget.pixels < 10_000_000


def elevation(
    marks=(),
    *,
    ghosts=False,
    shade=(0,) * 3,
    missing=(),
    mark_color=(0,) * 3,
    extra=False,
    scaled=1,
):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=520, height=270)
        for i, caption in enumerate(["Deep", "Shallow"]):
            page.insert_text((290 + i * 106, 44), caption, fontsize=14)
        for j, label in enumerate(["Lake", "Pond", "Lagoon"]):
            y = 92 + j * 64
            page.insert_text((22, y + 3), label, fontsize=14)
            if ghosts:
                page.insert_text((144, y + 5), "a", fontsize=15)
                page.insert_text((174, y + 5), "8", fontsize=13)
            for i in range(2 + int(extra and j == 2)):
                x = 308 + i * 92
                if (j, i) in missing:
                    continue
                page.draw_circle((x, y), 8, color=shade, width=1.6)
                if j < len(marks) and i in marks[j]:
                    page.draw_rect((x - 16, y - 16, x + 16, y + 16), color=mark_color, width=3)
        return Raster(page.get_pixmap(matrix=pymupdf.Matrix(scaled, scaled)))


@pytest.mark.parametrize("color", [(0.92, 0.1, 0.07), (0, 0, 0), (0.05, 0.18, 0.95)])
@pytest.mark.parametrize("shade", [(0,) * 3, (0.69,) * 3])
def test_one_complete_table_with_boxes_around_the_printed_rings(color, shade):
    left = elevation(ghosts=True, shade=shade)
    right = elevation([[0], [1], [1]], ghosts=True, shade=shade, mark_color=color)
    result = matrix(left, right)
    assert result and result["keys"] == [0, 1, 1]
    assert [len(row) for row in result["slots"]] == [2, 2, 2]


@pytest.mark.parametrize(
    "options", [dict(extra=True), dict(missing=[(0, 0)]), dict(missing=[(1, 0), (1, 1)])]
)
def test_incomplete_or_extra_radio_controls_never_shrink_a_table(options):
    raw = elevation()
    key = elevation([[0], [1], [1]], **options)
    result = matrix(raw, key)
    assert not result or not result["keys"]


def test_a_pre_marked_or_doubly_boxed_table_never_counts():
    left = elevation([[0], [1], [1]])
    assert not matrix(left, left)
    both = matrix(elevation(), elevation([[0], [1, 0], [1]]))
    assert not both or not both["keys"]


def faded_lists(keys=(), *, ink=0.84, extra=False, repeated=False, header=False):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=620, height=335)
        for i in range(2):
            x = 320
            y = 60 + i * 134
            choices = ["Morning", "Afternoon", "Midnight"]
            page.insert_text((26, y - 10), "Camp" if i == 0 else "Meeting", fontsize=15)
            if header:
                page.draw_rect((x, y - 26, x + 220, y), color=(ink,) * 3, fill=(0.87,) * 3)
                page.draw_polyline(
                    [(x + 198, y - 16), (x + 206, y - 7), (x + 213, y - 16)],
                    color=(0.38,) * 3,
                    width=2,
                )
            for j, word in enumerate(choices):
                fill = (0.82, 0.88, 0.62) if i < len(keys) and j == keys[i] else None
                page.draw_rect((x, y, x + 220, y + 26), color=(ink,) * 3, fill=fill, width=1.5)
                page.insert_text((x + 7, y + 18), word, fontsize=15)
                y += 26
        if repeated:
            for x in range(15, 295, 5):
                page.draw_line((x, 169), (x + 2, 169), color=(0, 0.7, 0.5), width=1)
        if extra:
            page.draw_line((18, 155), (252, 155), color=(0, 0.7, 0.5), width=2)
        return Raster(page.get_pixmap())


@pytest.mark.parametrize("header", [True, False])
def test_menu_includes_pale_row_boundaries(header):
    form = menus(faded_lists(header=header), faded_lists([0, 2], header=header))
    assert form and form["keys"] == [0, 2]
    assert [len(g) for g in form["slots"]] == [3, 3]


def test_distinguish_color_fringing_from_an_extra_answer_band():
    raw = faded_lists(ink=0.30, repeated=True)
    paired = menus(raw, faded_lists([2, 0], ink=0.30, repeated=True))
    assert paired and paired["keys"] == [2, 0]
    opposite = menus(raw, faded_lists([2, 0], ink=0.30, extra=True))
    assert not opposite or not opposite["keys"]


@pytest.mark.parametrize(
    "count,accepted",
    [("three", True), ("3", True), ("two", False), ("three items. Choose four", False)],
)
def test_pdf_rechecks_selection_count_after_reading_the_complete_deck(tmp_path, count, accepted):
    path = tmp_path / "ordering.pdf"
    prompt = f"Drag and drop. Which {count} should be arranged in order?"
    make_exercise(path, board(), board([3, 1, 2]), prompt, other_page=True)
    [q] = study.parse(str(path))["questions"]
    assert q["needsReview"] is not accepted
    assert q["activity"]["keys"] == ([3, 1, 2] if accepted else [])
    if accepted:
        assert q["finalAnswer"] == "D,B,C"
    else:
        assert "selection-count" in {r["code"] for r in q["confidenceReasons"]}


def test_complete_deck_does_not_override_another_warning(tmp_path):
    path = tmp_path / "missing-context.pdf"
    make_exercise(
        path,
        board(),
        board([3, 1, 2]),
        "Case study. Drag and drop. Choose three in order.",
        other_page=True,
    )
    [q] = study.parse(str(path))["questions"]
    assert q["needsReview"] and not q["activity"]["keys"]


def test_the_layout_sketch_comes_from_the_blank_picture_only(tmp_path):
    sketches = []
    for i, marks in enumerate([[[0], [0], [0]], [[1], [1], [1]]]):
        path = tmp_path / f"copy-{i}.pdf"
        make_exercise(path, sheet(), sheet(marks), "HOTSPOT - Select a column.")
        q = study.parse(str(path))["questions"][0]
        sketches.append(q["activity"]["sketch"])
    assert sketches[0] == sketches[1]
    assert len(sketches[0]) == 32 * 24
    assert Raster(sheet(rows=4)).sketch() != sketches[0]


def test_identical_bitmaps_stay_aligned_at_fractional_page_offsets():
    from graphics.exercise import Figure

    image = lists()
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=700, height=920)
        results = []
        for x, y, scale in [(51.125, 45.85, 0.79), (40.4, 525.15, 0.91)]:
            rect = pymupdf.Rect(x, y, x + scale * image.width, y + scale * image.height)
            page.insert_image(rect, pixmap=image)
        for info in page.get_image_info():
            frame = Figure(1, pymupdf.Rect(info["bbox"]), info["width"], info["height"])
            actual = frame.raster(pdf)
            assert (actual.w, actual.h) == (image.width, image.height)
            results.append(actual.gray)
        assert len(results) == 2 and results[0] == results[1]


def route_list(tint=None, *, alter=False):
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=470, height=245)
        for i, route in enumerate([16, (52 if alter else 51), 29, 74]):
            y = 40 + i * 36
            page.draw_rect(
                (100, y, 415, y + 36),
                color=(0.2, 0.2, 0.2),
                fill=tint if i == 1 else None,
                width=2,
            )
            page.insert_text((111, y + 23), f"Morning service on route {route}", fontsize=16)
        return Raster(page.get_pixmap())


@pytest.mark.parametrize(
    "fill", [(0.96, 0.76, 0.4), (0.25, 0.73, 1), (0.75, 0.6, 0.84), (0.4, 0.55, 0.75)]
)
def test_tinted_labels_can_be_compared_to_unshaded_text(fill):
    form = menus(route_list(), route_list(fill))
    assert form and form["keys"] == [1]


def test_changed_digit_in_an_otherwise_identical_label_needs_review():
    form = menus(route_list(), route_list((0.93, 1, 0.72), alter=True))
    assert not form or not form["keys"]


def test_grid_with_a_changed_digit_in_a_statement_needs_review():
    labels = [f"The shuttle leaves at 9:{n}." for n in (16, 29, 41)]
    changed = [labels[0], labels[1].replace("29", "28"), labels[2]]
    blank = Raster(sheet(names=labels))
    solved = Raster(sheet([[1], [1], [0]], names=changed))
    assert not matrix(blank, solved)["keys"]
