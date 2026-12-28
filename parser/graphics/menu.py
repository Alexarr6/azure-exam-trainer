"""Verify complete, unselected lists against a corresponding highlighted page."""

from __future__ import annotations

from statistics import median

from .raster import Box, Raster, similar


def _frames(image):
    found = []
    for rect in image.components:
        if rect.w < max(24, image.w * 0.12) or rect.h < 18:
            continue
        band = min(7, max(2, round(rect.h * 0.055)))
        edges = [Box(rect.left, y, rect.right, y + band) for y in (rect.top, rect.bottom - band)]
        sides = [Box(x, rect.top, x + band, rect.bottom) for x in (rect.left, rect.right - band)]
        if all(
            max(sum(c < 205 for c in line) for line in image.rows(b)) >= rect.w * 0.7 for b in edges
        ) and all(sum(min(row) < 205 for row in image.rows(b)) >= rect.h * 0.75 for b in sides):
            found.append(rect)
        if len(found) > 10:
            return []
    return sorted(found, key=lambda b: (b.top, b.left))


def _cells(image, frame):
    """Include faint dividers but reject incomplete or irregular row partitions."""
    pad = max(3, round(frame.w * 0.02))
    bounds = Box(frame.left + pad, frame.top, frame.right - pad, frame.bottom)
    runs = []
    for y, row in enumerate(image.rows(bounds), frame.top):
        if sum(value < 245 for value in row) < 0.9 * len(row):
            continue
        if not runs or runs[-1][-1] + 1 < y:
            runs.append([])
        runs[-1].append(y)
    if not 3 <= len(runs) <= 12:
        return []
    lines = [round(median(run)) for run in runs]
    heights = [b - a for a, b in zip(lines, lines[1:])]
    size = median(heights)
    if size < 9 or any(not size * 0.64 <= height <= size * 1.48 for height in heights):
        return []
    if any(len(run) > size * 0.38 for run in runs):
        return []
    cells = []
    for a, b in zip(lines, lines[1:]):
        cell = Box(frame.left, a, frame.right, b)
        pad = max(2, round(cell.h * 0.13))
        body = cell.grow(-pad)
        content = Box(body.left, body.top, body.right - round(body.w * 0.18), body.bottom)
        if not image.signature(content):
            if a == lines[0]:
                continue
            return []
        cells.append(cell)
    return cells if 2 <= len(cells) <= 10 else []


def _lists(image):
    groups = [_cells(image, b) for b in _frames(image)]
    if not all(groups):
        return []
    return groups


def _correspondence(source, target, cells):
    def row(y):
        return round(target.top + (y - source.top) * target.h / source.h)

    return [Box(target.left, row(c.top), target.right, row(c.bottom)) for c in cells]


def _outside_mark(image, selected):
    """Account for broad colored bands, including marks in any missed controls."""
    tolerance = max(2, min(box.h for box in selected) // 5)
    width = min(box.w for box in selected)
    step = max(1, width // 75)
    for y in range(image.h):
        spans = [box for box in selected if box.top - tolerance <= y < box.bottom + tolerance]
        row = image.rgb[y * image.w * 3 : (y + 1) * image.w * 3]
        count = 0
        for x in range(0, image.w, step):
            i = x * 3
            pixel = row[i : i + 3]
            if max(pixel) - min(pixel) < 25:
                continue
            if not any(box.left - tolerance <= x < box.right + tolerance for box in spans):
                count += step
        if count >= width * 0.55:
            return True
    return False


def _highlight(image, cell):
    pad = max(1, round(cell.h * 0.18))
    inside = image.color(cell.grow(-pad))
    edges = [
        max(
            image.color(Box(cell.left, y, cell.right, y + 1))
            for y in range(edge - pad, edge + pad + 1)
        )
        for edge in (cell.top, cell.bottom)
    ]
    sides = [
        max(
            image.color(Box(x, cell.top + pad, x + 1, cell.bottom - pad))
            for x in range(edge - pad, edge + pad + 1)
        )
        for edge in (cell.left, cell.right)
    ]
    return inside > 0.42 or (min(edges) > 0.62 and min(sides) > 0.4)


def menus(blank: Raster, solution: Raster | None):
    groups = _lists(blank)
    if not 1 <= len(groups) <= 10 or any(_highlight(blank, c) for g in groups for c in g):
        return None
    slots = [[blank.location(cell) for cell in group] for group in groups]
    form = {"kind": "menu", "slots": slots, "keys": [], "cards": []}
    if not solution:
        return form
    original = _frames(blank)
    solved = _frames(solution)
    if len(original) != len(solved):
        return form
    keys = []
    selected = []
    for source, frame, answer in zip(groups, original, solved):
        if abs(frame.w / answer.w * answer.h / frame.h - 1) > 0.13:
            return form
        target = _correspondence(frame, answer, source)
        for a, b in zip(source, target):
            border_a = max(2, round(a.h * 0.13))
            border_b = max(2, round(b.h * 0.13))
            if not similar(
                blank.signature(a.grow(-border_a)), solution.signature(b.grow(-border_b)), 0.80
            ):
                return form
        marks = [_highlight(solution, b) for b in target]
        if marks.count(True) != 1:
            return form
        keys.append(marks.index(True))
        selected.append(target[keys[-1]])
    if _outside_mark(solution, selected):
        return form
    return {**form, "keys": keys}
