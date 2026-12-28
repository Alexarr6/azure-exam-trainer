"""Match boxed items by their printed content and withhold ambiguous placements."""

from __future__ import annotations

import re
from collections import defaultdict

from .raster import Box, Raster, similar

SEQUENCE = re.compile(
    r"\b(?:sequence|in order|correct order|orden correcto|en orden|secuencia)\b", re.I
)
SUBSET = re.compile(
    r"\b(?:select|which|choose|elige|selecciona|qué)\s+(two|three|four|dos|tres|cuatro|[2-9])\b",
    re.I,
)


def _boxed_columns(image: Raster):
    """A pale edge can be the only indication that a whole step exists."""
    columns = defaultdict(list)
    for rect in image.connected(re.compile(rb"[\x00-\xeb]+")):
        if not image.w * 0.14 <= rect.w <= image.w * 0.58 or not 12 <= rect.h <= rect.w * 0.85:
            continue
        band = max(2, round(rect.h * 0.14))
        sides = [Box(x, rect.top, x + band, rect.bottom) for x in (rect.left, rect.right - band)]
        ends = [Box(rect.left, y, rect.right, y + band) for y in (rect.top, rect.bottom - band)]
        if not all(
            sum(min(row) <= 235 for row in image.rows(side)) >= rect.h * 0.78 for side in sides
        ):
            continue
        if not all(
            max(sum(c <= 235 for c in row) for row in image.rows(end)) >= rect.w * 0.78
            for end in ends
        ):
            continue
        key = next((x for x in columns if abs(x - rect.x) < rect.w * 0.04), rect.x)
        columns[key].append(rect)
        if len(columns) > 2 or len(columns[key]) > 10:
            return []
    if not columns or any(len(column) < 2 for column in columns.values()):
        return []
    start = min(min(b.top for b in col) for col in columns.values())
    for col in columns.values():
        col.sort(key=lambda rect: rect.top)
        last = start
        for box in col:
            gap = Box(box.left, last, box.right, box.top - 2)
            if box.top < last - 2 or image.signature(gap):
                return []
            last = box.bottom + 2
        if image.signature(Box(col[-1].left, last, col[-1].right, image.h)):
            return []
    return [column for _, column in sorted(columns.items())]


def _text(image, card):
    return image.signature(card.grow(-max(3, round(card.h * 0.1))))


def _lookup(tokens, label):
    if not label:
        return None
    ranked = sorted(((token.similarity(label), i) for i, token in enumerate(tokens)), reverse=True)
    if ranked[0][0] < 0.88 or ranked[0][0] - ranked[1][0] < 0.095:
        return None
    return ranked[0][1]


def _requested_count(prompt):
    match = SUBSET.search(prompt)
    if not match:
        return None
    number = match[1].lower()
    return (
        int(number)
        if number.isdigit()
        else {"two": 2, "dos": 2, "three": 3, "tres": 3, "four": 4, "cuatro": 4}[number]
    )


def cards(blank: Raster, solution: Raster | None, prompt: str):
    columns = _boxed_columns(blank)
    if not 1 <= len(columns) <= 2:
        return None
    tokens = columns[0]
    labels = [_text(blank, box) for box in tokens]
    if not all(labels):
        return None
    destinations = columns[1] if len(columns) == 2 else []
    if any(_text(blank, box) for box in destinations):
        return None
    ordered = bool(SEQUENCE.search(prompt))
    kind = "sequence" if ordered else "match"
    solved = _boxed_columns(solution) if solution else []
    keys = []
    if len(solved) == 2 and len(tokens) == len(solved[0]):
        repeated, filled = solved
        if not all(
            similar(label, _text(solution, other), 0.84) for label, other in zip(labels, repeated)
        ):
            return None
        keys = [_lookup(labels, _text(solution, box)) for box in filled]
        if None in keys or (ordered and len(set(keys)) != len(keys)):
            keys = []
        if destinations:
            if len(filled) != len(destinations) or any(
                abs(a.y / blank.h - b.y / solution.h) > min(a.h / blank.h * 0.35, 0.04)
                for a, b in zip(destinations, filled)
            ):
                keys = []
        elif (
            keys
            and len(set(keys)) == len(keys)
            and (ordered or _requested_count(prompt) == len(keys))
        ):
            destinations = [
                Box(
                    round(b.left * blank.w / solution.w),
                    round(b.top * blank.h / solution.h),
                    round(b.right * blank.w / solution.w),
                    round(b.bottom * blank.h / solution.h),
                )
                for b in filled
            ]
            if any(_text(blank, box) for box in destinations):
                return None
            if not ordered:
                kind = "subset"
    count = _requested_count(prompt)
    if not destinations:
        return None
    if count is not None and count != len(destinations):
        keys = []
    return {
        "kind": kind,
        "keys": keys,
        "slots": [[blank.location(d)] for d in destinations],
        "cards": [blank.location(box) for box in tokens],
    }
