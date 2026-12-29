"""Read the question side of a form in bounded, independently spaced strips."""

from __future__ import annotations

import math
import os
import re
from statistics import median

import pymupdf

from .raster import Box, Raster

MIN_DPI = 92
MAX_OCR_PIXELS = 4_500_000


def _read(page, dpi):
    directory = os.getenv("TESSDATA_PREFIX")
    if not directory or dpi < MIN_DPI:
        return []
    recognized = page.get_textpage_ocr(language="eng+spa", dpi=dpi, full=True, tessdata=directory)
    return page.get_text("words", textpage=recognized, sort=True)[:1200]


def lines(words):
    """Cluster by baselines instead of the OCR engine's column reading order."""
    rows = []
    for word in sorted(words, key=lambda w: ((w[1] + w[3]) / 2, w[0])):
        if not rows or abs(
            median((w[1] + w[3]) / 2 for w in rows[-1]) - (word[1] + word[3]) / 2
        ) > 0.6 * max(word[3] - word[1], median(w[3] - w[1] for w in rows[-1])):
            rows.append([])
        rows[-1].append(word)
    return [sorted(row, key=lambda w: w[0]) for row in rows]


def words_for(image: Raster):
    dpi = min(144, int(72 * math.sqrt(MAX_OCR_PIXELS / (image.w * image.h))))
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=image.w, height=image.h)
        pix = pymupdf.Pixmap(pymupdf.csGRAY, image.w, image.h, image.gray, False)
        page.insert_image(page.rect, pixmap=pix)
        return _read(page, dpi)


def _trim(image, box):
    box = image.clip(box)
    if box.w < 3 or box.h < 4:
        return
    rows = list(image.rows(box))
    ink = []
    for i, line in enumerate(rows):
        if sum(v < 166 for v in line) > box.w * 0.7:
            continue
        if min(line) < 182:
            ink.append(i)
    if len(ink) < 3:
        return
    top, bottom = min(ink), max(ink) + 1
    cols = list(zip(*rows[top:bottom]))
    xs = [i for i, c in enumerate(cols) if min(c) < 182]
    if len(xs) < 2:
        return
    left, right = min(xs), max(xs) + 1
    return Box(
        box.left + max(0, left - 3),
        box.top + max(0, top - 4),
        min(box.right, box.left + right + 3),
        min(box.bottom, box.top + bottom + 4),
    )


def read_strips(image, boxes):
    """Batch OCR with padding so adjacent choices never share a text line."""
    if not boxes or len(boxes) > 120:
        return []
    spans = [_trim(image, box) for box in boxes]
    present = [b for b in spans if b]
    if not present:
        return [""] * len(spans)
    size = int(median(b.h for b in present))
    gap = max(15, min(44, size))
    width = max(b.w for b in present) + gap * 2
    height = sum(b.h + gap for b in present) + gap
    dpi = min(
        246,
        max(100, round(2100 / max(size, 1))),
        int(72 * math.sqrt(MAX_OCR_PIXELS / (width * height))),
    )
    if dpi < MIN_DPI:
        return [""] * len(spans)
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=width, height=height)
        positions = []
        top = gap
        for index, box in enumerate(spans):
            if not box:
                continue
            data = b"".join(image.rows(box))
            pix = pymupdf.Pixmap(pymupdf.csGRAY, box.w, box.h, data, False)
            page.insert_image((gap, top, gap + box.w, top + box.h), pixmap=pix)
            positions.append((top, top + box.h, index))
            top += box.h + gap
        assigned = [[] for _ in boxes]
        for word in _read(page, dpi):
            y = (word[1] + word[3]) / 2
            for top, bottom, i in positions:
                if top - 2 <= y <= bottom + 2:
                    assigned[i].append(word)
                    break
        return [
            " ".join(w[4] for row in lines(group) for w in row)[:800].strip() for group in assigned
        ]


def simple_table(words):
    """Require repeated, aligned columns and keep every nonempty text cell."""
    rows = lines(words)
    if not 2 <= len(rows) <= 35:
        return
    size = median(w[3] - w[1] for w in words)
    if size < 2:
        return
    cells = []
    for row in rows:
        result = []
        for word in row:
            if not result or word[0] - result[-1][-1][2] > max(3, size * 0.68):
                result.append([])
            result[-1].append(word)
        cells.append(result)
    if len({len(row) for row in cells}) != 1 or not 2 <= len(cells[0]) <= 10:
        return
    for i, col in enumerate(zip(*cells)):
        left = [cell[0][0] for cell in col]
        right = [cell[-1][2] for cell in col]
        if min(max(left) - min(left), max(right) - min(right)) > size * 0.9:
            numeric = all(
                re.fullmatch(r"[+-]?\d+(?:[.,]\d+)?%?", cell[0][4]) and len(cell) == 1
                for cell in col
            )
            if not i or not numeric:
                return
    values = [[" ".join(w[4] for w in cell) for cell in row] for row in cells]
    if any(len(v) > 256 or not any(c.isalnum() for c in v) for row in values for v in row):
        return
    return values
