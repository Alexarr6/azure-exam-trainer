"""Match boxed items by their printed content and withhold ambiguous placements."""

from __future__ import annotations

import re
from collections import defaultdict

from .menu import _rules
from .raster import Box, Raster, similar

SEQUENCE = re.compile(
    r"\b(?:sequence|in order|correct order|orden correcto|en orden|secuencia)\b", re.I
)
SUBSET = re.compile(
    r"\b(?:select|which|choose|elige|selecciona|qué)\s+(two|three|four|dos|tres|cuatro|[2-9])\b",
    re.I,
)


def _boxed_columns(image: Raster):
    rules = _rules(image)
    columns = defaultdict(list)
    for i, top in enumerate(rules):
        if not image.w * 0.14 <= top.w <= image.w * 0.58:
            continue
        slop = max(3, round(top.w * 0.04))
        for bottom in rules[i + 1 :]:
            if abs(bottom.left - top.left) > slop or abs(bottom.right - top.right) > slop:
                continue
            if (bottom.y - top.y) < 12:
                break
            if (bottom.y - top.y) > top.w * 0.85:
                break
            rect = Box(
                round((top.left + bottom.left) / 2),
                round(top.y),
                round((top.right + bottom.right) / 2),
                round(bottom.y),
            )
            sides = [
                Box(edge - slop, rect.top, edge + slop, rect.bottom)
                for edge in (rect.left, rect.right)
            ]
            if all(
                sum(any(c < 212 for c in row) for row in image.rows(side)) >= rect.h * 0.65
                for side in sides
            ):
                column = next((k for k in columns if abs(k - rect.x) < slop), rect.x)
                columns[column].append(rect)
            break
    return [column for _, column in sorted(columns.items()) if 2 <= len(column) <= 10]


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
    if not destinations:
        return None
    return {
        "kind": kind,
        "keys": keys,
        "slots": [[blank.location(d)] for d in destinations],
        "cards": [blank.location(box) for box in tokens],
    }
