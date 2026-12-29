"""Build text controls from the blank side only, without deriving a solution."""

from __future__ import annotations

import os
import re
from statistics import median

import pymupdf

from .cards import cards as read_cards
from .continuation import locate_blank
from .exercise import PLACEMENT
from .grid import matrix
from .menu import menus
from .rehearsal import menu_context, rehearse
from .raster import Box, Raster, MAX_PIXELS
from .tables import read_table, read_window
from .transcribe import read_strips, lines, words_for


def _pixels(image, zone):
    return Box(
        *(round(v * s) for v, s in zip(zone, (image.w, image.h, image.w, image.h), strict=True))
    )


def _grid(image, rows):
    centers = [row[0].y for row in rows]
    if len(centers) < 2:
        return
    pitch = median(b - a for a, b in zip(centers, centers[1:]))
    left = min(row[0].left for row in rows)
    right = max(row[-1].right for row in rows)
    start, stop = (0, left) if left > image.w - right else (right, image.w)
    top = round(centers[0] - pitch * 0.49)
    boundaries = [
        top,
        *[round((a + b) / 2) for a, b in zip(centers, centers[1:])],
        round(centers[-1] + pitch * 0.49),
    ]
    captions = [Box(start, a, stop, b) for a, b in zip(boundaries, boundaries[1:])]
    cols = [box.x for box in rows[0]]
    span = min(b - a for a, b in zip(cols, cols[1:])) * 0.48
    titles = [
        Box(round(x - span), max(0, round(top - pitch * 1.25)), round(x + span), top) for x in cols
    ]
    values = read_strips(image, captions + titles)
    return values[: len(rows)], [values[len(rows) :]]


def _menu(image, rows):
    captions = []
    cells = []
    for row in rows:
        first = row[0]
        left = max(
            (
                r[0].right
                for r in rows
                if r[0].right < first.left and abs(r[0].top - first.top) < first.h
            ),
            default=0,
        )
        top = round(first.top - 1.6 * first.h)
        captions.append(Box(left, top, first.left - 1, first.top + 1))
        cells.extend(
            Box(
                cell.left + 3,
                cell.top + max(2, round(cell.h * 0.09)),
                cell.right - 3,
                cell.bottom - max(2, round(cell.h * 0.09)),
            )
            for cell in row
        )
    values = read_strips(image, captions + cells)
    choices = []
    index = len(rows)
    for row in rows:
        choices.append(values[index : index + len(row)])
        index += len(row)
    return values[: len(rows)], choices


def _deck(image, rows, cards, kind):
    captions = []
    if kind == "match":
        right = max(box.right for box in cards)
        for (box,) in rows:
            captions.append(Box(right + 2, box.top, box.left - 2, box.bottom))
    cells = [box.grow(-max(2, round(box.h * 0.06))) for box in cards]
    values = read_strips(image, cells + captions)
    return values[len(cards) :] if captions else [""] * len(rows), [values[: len(cards)]]


def read_form(image, activity, prompt):
    if not os.getenv("TESSDATA_PREFIX"):
        return
    kind = activity["kind"]
    rows = [[_pixels(image, zone) for zone in row] for row in activity["slots"]]
    if kind == "image" or not rows:
        controls = (
            read_cards(image, None, prompt)
            if PLACEMENT.search(prompt)
            else matrix(image, None) or menus(image, None)
        )
        if controls and controls["slots"]:
            if recognized := read_form(image, controls, prompt):
                return recognized
        return rehearse(image, prompt)
    if kind == "grid":
        result = _grid(image, rows)
    elif kind == "menu":
        result = _menu(image, rows)
    else:
        result = _deck(image, rows, [_pixels(image, zone) for zone in activity["cards"]], kind)
    if not result:
        return
    labels, choices = result
    if len(labels) != len(rows) or not any(text for group in choices for text in group):
        return
    form = {"kind": kind, "rows": labels, "choices": choices}
    if kind == "menu" and (
        not all(labels) or any(abs(a[0].top - b[0].top) < 10 for a, b in zip(rows, rows[1:]))
    ):
        frames = [Box(r[0].left, max(0, r[0].top - r[0].h), r[0].right, r[-1].bottom) for r in rows]
        if context := menu_context(lines(words_for(image)), frames, labels):
            form["context"] = context
    return form


def _bounded(page, rect):
    if page.rotation or not page.rect.contains(rect) or rect.is_empty:
        raise ValueError("Invalid source area")
    for item in page.get_image_info():
        if max(abs(a - b) for a, b in zip(item["bbox"], rect)) > 0.1:
            continue
        w, h = item["width"], item["height"]
        if not (1 < w and 1 < h and (w + 2) * (h + 2) <= MAX_PIXELS):
            return
        return Raster(
            page.get_pixmap(matrix=rect.torect(pymupdf.Rect(0, 0, w, h)), clip=rect, annots=False)
        )


def _recover(pdf, source, result):
    prompt = source.get("prompt", "")
    found = locate_blank(pdf, source.get("sourcePage"), prompt)
    if not found:
        return
    blank = found[-1]
    if (blank.width + 2) * (blank.height + 2) > MAX_PIXELS:
        return
    image = blank.raster(pdf)
    form = read_form(image, {"kind": "image", "slots": []}, prompt)
    if not form:
        return
    result["form"] = form
    result["formPage"] = blank.page
    covered = source.get("windows", [])
    pages = set()
    for index, f in enumerate(found[:-1]):
        if any(
            area["page"] == f.page
            and area["top"] <= f.rect.y0 + 1
            and f.rect.y1 <= area["bottom"] + 1
            for area in covered
        ):
            continue
        if index < 3 and (table := read_table(pdf, f)):
            result["tables"].append(table)
        else:
            pages.add(f.page)
    if pages:
        result["referencePages"] = sorted(pages)


def describe(pdf, source):
    result = {"tables": [], "remaining": []}
    activity = source.get("activity")
    prompt = source.get("prompt", "")
    interactive = bool(
        re.search(
            r"\b(?:hot\s*(?:spot|area)|answer area|área de respuesta|zona activa|drop.down)\b",
            prompt,
            re.I,
        )
        or PLACEMENT.search(prompt)
    )
    if interactive and (not activity or activity["kind"] == "image") and source.get("sourcePage"):
        _recover(pdf, source, result)
    if activity and not result.get("form"):
        blank = activity["blank"]
        rect = pymupdf.Rect(blank["left"], blank["top"], blank["right"], blank["bottom"])
        image = _bounded(pdf[blank["page"] - 1], rect)
        if image and (form := read_form(image, activity, source.get("prompt", ""))):
            result["form"] = form
    for i, area in enumerate(source.get("windows", [])):
        try:
            tables, grid, keep = read_window(
                pdf, area, prompt, interactive and not activity and not result.get("form")
            )
        except (ValueError, RuntimeError, OverflowError, pymupdf.mupdf.FzErrorBase):
            tables, grid, keep = [], None, True
        if grid:
            result["form"] = grid
        if len(result["tables"]) + len(tables) <= 6:
            result["tables"].extend(tables)
        else:
            keep = True
        if keep:
            result["remaining"].append(i + 1)
    return result
