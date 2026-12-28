"""Verify list answers against the printed unselected rows and their text."""

from __future__ import annotations

import re
from statistics import median

from .raster import Box, Raster, similar


def _rules(image: Raster):
    """Merge horizontal borders without relying on fixed pixel coordinates."""
    stroke = re.compile(rb"[\x00-\xd0]{%d,}" % max(20, round(image.w * 0.13)))
    lines = []
    for y, row in enumerate(image.rows(Box(0, 0, image.w, image.h))):
        for match in stroke.finditer(row):
            a, b = match.span()
            prior = next(
                (
                    i
                    for i in range(len(lines) - 1, max(-1, len(lines) - 6), -1)
                    if lines[i].bottom >= y - 1
                    and abs(lines[i].left - a) <= 5
                    and abs(lines[i].right - b) <= 5
                ),
                None,
            )
            if prior is not None:
                lines[prior] = lines[prior].union(Box(a, y, b, y + 1))
            else:
                lines.append(Box(a, y, b, y + 1))
            if len(lines) > 480:
                return []
    return sorted(lines, key=lambda b: b.y)


def _lists(image: Raster):
    groups = []
    for line in _rules(image):
        tolerance = max(4, line.w * 0.04)
        column = next(
            (
                g
                for g in groups
                if abs(g[0].left - line.left) < tolerance
                and abs(g[0].right - line.right) < tolerance
            ),
            None,
        )
        if column is None:
            groups.append([line])
        else:
            column.append(line)
    found = []
    for lines in groups:
        if len(lines) < 3:
            continue
        heights = [b.y - a.y for a, b in zip(lines, lines[1:]) if b.y - a.y >= 8]
        if len(heights) < 2:
            continue
        height = median(heights)
        clusters = []
        for line in lines:
            if not clusters or not 0.72 * height <= line.y - clusters[-1][-1].y <= 1.28 * height:
                clusters.append([])
            clusters[-1].append(line)
        for group in clusters:
            if len(group) < 3:
                continue
            left = round(median(line.left for line in group))
            right = round(median(line.right for line in group))
            cells = [Box(left, round(a.y), right, round(b.y)) for a, b in zip(group, group[1:])]
            usable = []
            for cell in cells:
                margin = max(2, round(cell.h * 0.1))
                if image.signature(cell.grow(-margin)):
                    usable.append(cell)
                elif usable:
                    return []
            if not 2 <= len(usable) <= 10:
                return []
            found.append(usable)
    return sorted(found, key=lambda group: (group[0].top, group[0].left))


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
    solved = _lists(solution)
    if list(map(len, groups)) != list(map(len, solved)):
        return form
    keys = []
    for source, target in zip(groups, solved):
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
    return {**form, "keys": keys}
