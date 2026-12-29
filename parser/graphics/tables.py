"""Read bounded data tables without inventing cell values or replacing unknown diagrams."""

from __future__ import annotations

import re
import sys
from contextlib import redirect_stdout

import pymupdf

from .exercise import _figures
from .raster import Box, MAX_PIXELS
from .transcribe import lines, read_strips, simple_table, words_for


def _rulings(scanlines):
    groups = []
    for pos, line in enumerate(scanlines):
        if sum(v < 185 for v in line) < 0.78 * len(line):
            continue
        if not groups or groups[-1][-1] + 1 != pos:
            groups.append([])
        groups[-1].append(pos)
    if any(len(g) > 7 for g in groups):
        return []
    return [(g[0], g[-1]) for g in groups]


def _ruled(image):
    data = list(image.rows(Box(0, 0, image.w, image.h)))
    rows = _rulings(data)
    if not 3 <= len(rows) <= 36:
        return
    cols = _rulings(zip(*data))
    if not 3 <= len(cols) <= 11:
        return
    for axis, limit in ((rows, image.h), (cols, image.w)):
        edge = max(10, limit * 0.06)
        if axis[0][0] > edge or limit - axis[-1][1] > edge:
            return
    boxes = []
    for (_, top), (bottom, _) in zip(rows, rows[1:]):
        for (_, left), (right, _) in zip(cols, cols[1:]):
            if right - left < 12 or bottom - top < 9:
                return
            boxes.append(Box(left + 2, top + 2, right - 1, bottom - 1))
    if len(boxes) > 120:
        return
    values = read_strips(image, boxes)
    if len(values) != len(boxes) or not all(v and any(c.isalnum() for c in v) for v in values):
        return
    width = len(cols) - 1
    return [values[i : i + width] for i in range(0, len(values), width)]


def read_table(pdf, figure):
    if (figure.width + 2) * (figure.height + 2) > MAX_PIXELS:
        return
    image = figure.raster(pdf)
    return _ruled(image) or simple_table(words_for(image))


def borderless(words):
    """Use only consecutive text lines with multiple, aligned fields."""
    if not 4 <= len(words) <= 800:
        return []
    runs = []
    current = []
    for row in lines(words):
        if not any(b[0] - a[2] > max(5, (a[3] - a[1]) * 0.8) for a, b in zip(row, row[1:])):
            current = []
            continue
        if current and row[0][1] - current[-1][3] > 2 * (row[0][3] - row[0][1]):
            current = []
        if not current:
            runs.append(current)
        current.extend(row)
    return [table for run in runs if (table := simple_table(run))]


def _valid(rows):
    return (
        2 <= len(rows) <= 35
        and 2 <= len(rows[0]) <= 10
        and all(len(row) == len(rows[0]) and all(v and len(v) <= 1200 for v in row) for row in rows)
    )


def _response(rows):
    if not 2 <= len(rows) <= 25 or not 3 <= len(rows[0]) <= 11:
        return
    choices = rows[0][1:]
    labels = [r[0] for r in rows[1:]]
    if not all(labels) or not all(choices) or len(set(choices)) != len(choices):
        return
    if all(
        len(row) == len(rows[0]) and all(re.fullmatch(r"[○◯□◻◯☐]?", v) for v in row[1:])
        for row in rows[1:]
    ):
        return {"kind": "grid", "rows": labels, "choices": [choices]}


def _vectors(page, clip, interactive):
    with redirect_stdout(sys.stderr):
        tables = page.find_tables(clip=clip, strategy="lines_strict").tables
    if not 1 <= len(tables) <= 6:
        return [], None, []
    values, boxes = [], []
    grid = None
    for table in tables:
        rect = pymupdf.Rect(table.bbox)
        if not clip.contains(rect):
            return [], None, []
        data = [[" ".join((v or "").split()) for v in row] for row in table.extract()]
        if interactive and (form := _response(data)):
            if grid:
                return [], None, []
            grid = form
        elif _valid(data):
            values.append(data)
        else:
            return [], None, []
        boxes.append(rect + (-2, -2, 2, 2))
    return values, grid, boxes


def _paper(drawing):
    return (
        drawing["type"] == "f"
        and drawing["fill"]
        and min(drawing["fill"]) >= 0.99
        and len(drawing["items"]) == 1
        and drawing["items"][0][0] == "re"
    )


def _only_background(page, clip, prompt, figures, backing):
    """Hide a backing scan only if the entire visible foreground is already represented."""
    if (clip.width + 2) * (clip.height + 2) > MAX_PIXELS:
        return False
    words = page.get_text("words", clip=clip)
    if len(words) > 1600:
        return False
    visible = [word for word in words if clip.y0 <= (word[1] + word[3]) / 2 <= clip.y1]
    if "".join(w[4] for w in visible).casefold() not in "".join(prompt.split()).casefold():
        return False
    pix = page.get_pixmap(clip=clip, colorspace=pymupdf.csGRAY, annots=False)
    sample = bytearray(pix.samples)
    boxes = [pymupdf.Rect(w[:4]) for w in words] + [f.rect for f in figures]
    for box in boxes:
        rect = (box + (-1, -1, 1, 1)).irect & pix.irect
        if rect.is_empty:
            continue
        white = b"\xff" * rect.width
        for y in range(rect.y0, rect.y1):
            start = (y - pix.y) * pix.width + rect.x0 - pix.x
            sample[start : start + rect.width] = white
    if re.search(rb"[\x00-\xaf]", sample):
        return False
    for rect in backing:
        if rect.width < clip.width * 0.75:
            continue
        for offset in range(4):
            for edge in (rect.irect.x0 + offset, rect.irect.x1 - 1 - offset):
                column = edge - pix.x
                if 0 <= column < pix.width:
                    sample[column :: pix.width] = b"\xff" * pix.height
    return len(re.findall(rb"[\x00-\xe0]", sample)) < 4


def read_window(pdf, area, prompt, interactive):
    page = pdf[area["page"] - 1]
    clip = pymupdf.Rect(0, area["top"], page.rect.width, area["bottom"])
    if page.rotation or not page.rect.contains(clip):
        return [], None, True
    figures = _figures(pdf, [area], {})
    drawings = [
        d
        for d in page.get_drawings()
        if not _paper(d) and not (d["rect"] + (-1, -1, 1, 1) & clip).is_empty
    ]
    if len(figures) > 6 or len(drawings) > 500:
        return [], None, True
    tables = []
    form = None
    keep = False
    if drawings:
        tables, form, boxes = _vectors(page, clip, interactive)
        keep = not boxes or any(
            not any(rect.contains(d["rect"]) for rect in boxes) for d in drawings
        )
    if not drawings and not figures:
        words = page.get_text("words", clip=clip)
        tables = borderless(words)
        if not tables and words:
            visible = [w for w in words if clip.y0 <= (w[1] + w[3]) / 2 <= clip.y1]
            compact = "".join(w[4] for w in visible).casefold()
            keep = compact not in "".join(prompt.split()).casefold()
    for figure in figures:
        if len(tables) >= 6:
            keep = True
            break
        if table := read_table(pdf, figure):
            tables.append(table)
        else:
            keep = True
    if not drawings and not keep:
        backing = [
            pymupdf.Rect(item["bbox"])
            for item in page.get_image_info()
            if clip.intersects(item["bbox"])
            and not any(f.rect.contains(pymupdf.Rect(item["bbox"])) for f in figures)
        ]
        if backing:
            keep = len(backing) > 8 or not _only_background(page, clip, prompt, figures, backing)
    return tables, form, keep
