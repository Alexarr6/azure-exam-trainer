"""Recover one-choice-per-row matrices only from matching pairs of images."""

from __future__ import annotations

import re
from collections import defaultdict
from statistics import median

from .raster import Box, Raster, similar


LIGHT = re.compile(rb"[\x00-\xd0]+")


def _symmetric(image, box, limit):
    width = max(1, round(min(box.w, box.h) * 0.23))
    parts = (
        Box(round(box.x) - width, box.top, round(box.x) + width, box.top + width),
        Box(round(box.x) - width, box.bottom - width, round(box.x) + width, box.bottom),
        Box(box.left, round(box.y) - width, box.left + width, round(box.y) + width),
        Box(box.right - width, round(box.y) - width, box.right, round(box.y) + width),
    )
    return all(any(min(row) <= limit for row in image.rows(area)) for area in parts)


def _controls(image: Raster, *, soft=False):
    """Treat an enclosing mark and the printed ring as one control."""
    shapes = image.connected(LIGHT) if soft else image.components
    limit = 208 if soft else 154
    possible = []
    for box in shapes:
        size = min(box.h, box.w)
        if size < 5 or size > min(image.h / 3, image.w / 6) or not 0.72 <= box.w / box.h <= 1.36:
            continue
        if not _symmetric(image, box, limit):
            continue
        possible.append(box)
        if len(possible) > 300:
            return [], set()
    candidates = []
    framed = set()
    for box in possible:
        size = min(box.w, box.h)
        if image.ink(box.grow(max(2, size * 0.38))) != image.ink(box):
            continue
        inner = [
            other
            for other in possible
            if other is not box
            and box.left < other.left
            and other.right < box.right
            and box.top < other.top
            and other.bottom < box.bottom
            and 1.4 <= box.w / other.w <= 3
            and 1.4 <= box.h / other.h <= 3
        ]
        if (
            len(inner) == 1
            and image.ink(box) > 7 * size
            and image.ink(inner[0].grow(-min(inner[0].w, inner[0].h) * 0.36)) == 0
        ):
            candidates.append(inner[0])
            framed.add(inner[0])
        elif 0.8 <= box.w / box.h <= 1.25 and size <= min(image.h / 4, image.w / 8):
            candidates.append(box)
    return list(dict.fromkeys(candidates)), framed


def _lattice(controls):
    if len(controls) < 4:
        return []
    lines = []
    for box in sorted(controls, key=lambda r: r.y):
        if not lines or box.y - lines[-1][0].y > box.h * 0.4:
            lines.append([])
        lines[-1].append(box)
    groups = defaultdict(list)
    for line in lines:
        ordered = sorted(line, key=lambda r: r.x)
        if not 2 <= len(ordered) <= 10:
            continue
        size = median(r.w for r in ordered)
        if any(abs(r.w - size) > size * 0.35 for r in ordered):
            continue
        if any(b.x - a.x < size * 2 for a, b in zip(ordered, ordered[1:])):
            continue
        cols = tuple(r.x for r in ordered)
        key = next(
            (
                k
                for k in groups
                if len(k) == len(cols) and all(abs(a - b) <= size * 0.55 for a, b in zip(k, cols))
            ),
            cols,
        )
        groups[key].append(ordered)
    layouts = [rows for rows in groups.values() if 2 <= len(rows) <= 24]
    if len(layouts) != 1:
        return []
    rows = layouts[0]
    size = median(box.h for row in rows for box in row)
    if any(b[0].y - a[0].y < size * 1.7 for a, b in zip(rows, rows[1:])):
        return []
    if len(controls) != sum(map(len, rows)):
        return []
    return rows


def _matrix(image):
    """Only one size-consistent lattice may be present, including partial rows."""
    for soft in (False, True):
        controls, framed = _controls(image, soft=soft)
        layouts = set()
        for width in sorted({b.w for b in controls}):
            cohort = [b for b in controls if 0.76 * width <= b.w <= 1.26 * width]
            rows = _lattice(cohort)
            if not rows:
                continue
            if any(
                abs(other.x - box.x) < width * 0.5 and other not in cohort
                for other in controls
                for box in rows[0]
            ):
                continue
            layouts.add(tuple(tuple(line) for line in rows))
        if len(layouts) > 1:
            return [], set()
        if layouts:
            return list(next(iter(layouts))), framed
    return [], set()


def _mark(image, box):
    size = min(box.w, box.h)
    inside = box.grow(-round(size * 0.32))
    area = max(1, inside.w * inside.h)
    color = image.color(box.grow(size * 0.45))
    density = image.ink(inside) / area
    if color >= 0.14 or density >= 0.52:
        return True
    if color <= 0.035 and density < 0.16:
        return False
    return None


def _labels(image, rows):
    """Verify row statements and column headings separately from check marks."""
    first = rows[0][0]
    width = round(median(r.w for line in rows for r in line))
    left = first.left - width
    right = rows[0][-1].right + width
    if max(left, image.w - right) < width * 4:
        return []
    centers = [line[0].y for line in rows]
    half = min((b - a) / 2 for a, b in zip(centers, centers[1:]))
    labels = []
    for i, y in enumerate(centers):
        top = round((centers[i - 1] + y) / 2 if i else y - half)
        bottom = round((centers[i + 1] + y) / 2 if i + 1 < len(rows) else y + half)
        span = (
            Box(0, top, left, bottom)
            if left >= image.w - right
            else Box(right, top, image.w, bottom)
        )
        labels.append(image.signature(span, trim_rules=True))
    for control in rows[0]:
        labels.append(
            image.signature(
                Box(
                    control.left - width * 2, 0, control.right + width * 2, round(centers[0] - half)
                ),
                trim_rules=True,
            )
        )
    return labels


def matrix(blank: Raster, solution: Raster | None):
    rows, source_frames = _matrix(blank)
    if not rows or any(
        r in source_frames or _mark(blank, r) is not False for line in rows for r in line
    ):
        return None
    slots = [[blank.location(b.grow(min(b.h, b.w) * 0.46)) for b in line] for line in rows]
    form = {"kind": "grid", "slots": slots, "keys": [], "cards": []}
    if not solution:
        return form
    answer, frames = _matrix(solution)
    if len(answer) != len(rows) or len(answer[0]) != len(rows[0]):
        return form
    source = _labels(blank, rows)
    target = _labels(solution, answer)
    if (
        not source
        or len(source) != len(target)
        or not all(similar(a, b) for a, b in zip(source, target))
    ):
        return form
    keys = []
    for line in answer:
        marks = [box in frames or _mark(solution, box) for box in line]
        if None in marks or marks.count(True) != 1:
            return form
        keys.append(marks.index(True))
    return {**form, "keys": keys}
