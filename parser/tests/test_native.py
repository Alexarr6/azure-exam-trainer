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
            [(60, "The description continues."), (96, image())],
            [(100, "Additional observations.")],
            [(20, sheet().tobytes()), (160, "Answer:"), (196, image("Confidential solution text"))],
        ],
    )
    with pymupdf.open(path) as pdf:
        result = describe(pdf, {"sourcePage": 1, "prompt": prompt})
    assert result["formPage"] == 4
    assert result["referencePages"] == [2]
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
