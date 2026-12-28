"""Match boxed items by their printed content and withhold ambiguous placements."""

from __future__ import annotations

import re
from collections import defaultdict
from itertools import combinations
from statistics import median

from .labels import captions, reconcile
from .raster import Box, Raster, similar

SEQUENCE = re.compile(
    r"\b(?:sequence|in order(?!\s+to\b)|correct order|which order|orden correcto|en orden|secuencia)\b",
    re.I,
)
UNORDERED = re.compile(
    r"\b(?:any order|order (?:is )?(?:irrelevant|not important)|cualquier orden|sin orden)\b", re.I
)
SUBSET = re.compile(
    r"\b(?:select|which|choose|elige|selecciona|qué)\s+(two|three|four|five|six|seven|eight|nine|ten|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|10|[2-9])\b",
    re.I,
)


def _boxed_columns(image: Raster, *, strip=False):
    """A pale edge can be the only indication that a whole step exists."""
    columns = defaultdict(list)
    for rect in image.connected(re.compile(rb"[\x00-\xeb]+")):
        if (
            not image.w * 0.14 <= rect.w <= image.w * (1 if strip else 0.58)
            or not 12 <= rect.h <= rect.w * 0.85
        ):
            continue
        band = max(2, round(rect.h * 0.14))
        sides = [Box(x, rect.top, x + band, rect.bottom) for x in (rect.left, rect.right - band)]
        ends = [Box(rect.left, y, rect.right, y + band) for y in (rect.top, rect.bottom - band)]
        coverage = [sum(min(row) <= 235 for row in image.rows(side)) / rect.h for side in sides]
        coverage.extend(
            sum(min(line) <= 235 for line in zip(*image.rows(end))) / rect.w for end in ends
        )
        if sum(value >= 0.78 for value in coverage) < 3:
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
    return image.signature(card.grow(-max(3, round(card.h * 0.1))), trim_rules=True)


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

    if number.isdigit():
        return int(number)
    for words in (
        "two three four five six seven eight nine ten",
        "dos tres cuatro cinco seis siete ocho nueve diez",
    ):
        if number in words.split():
            return words.split().index(number) + 2


def _unfilled(blank, destinations, labels):
    fields = [_text(blank, box) for box in destinations]
    if not any(fields):
        return True
    if not all(fields) or any(_lookup(labels, field) is not None for field in fields):
        return False
    return all(similar(fields[0], field, 0.8) for field in fields[1:])


def _project(tokens, repeated, filled):
    """Align the decks even when a solution screenshot has wider margins."""
    scale = median(a.w / b.w for a, b in zip(tokens, repeated))
    x = median(a.x - scale * b.x for a, b in zip(tokens, repeated))
    y = median(a.y - scale * b.y for a, b in zip(tokens, repeated))
    if any(
        max(abs(a.x - scale * b.x - x), abs(a.y - scale * b.y - y)) > a.h * 0.3
        for a, b in zip(tokens, repeated)
    ):
        return []
    return [
        Box(
            round(x + r.left * scale),
            round(y + r.top * scale),
            round(x + r.right * scale),
            round(y + r.bottom * scale),
        )
        for r in filled
    ]


def _same_destinations(blank, solution, columns, solved):
    def title(image, groups, i):
        rect = groups[1][i]
        return image.signature(
            Box(max(r.right for r in groups[0]) + 2, rect.top, rect.left - 2, rect.bottom)
        )

    for i in range(len(columns[1])):
        a, b = title(blank, columns, i), title(solution, solved, i)
        if (a or b) and not similar(a, b, 0.80):
            return False
    return True


def _aligned_decks(solution, tokens, labels, repeated, keys):
    """Only placed tokens may disappear from the original deck."""
    if len(repeated) > len(tokens):
        return None
    marks = [_text(solution, box) for box in repeated]
    indexes = set(range(len(tokens)))
    matches = []
    for subset in combinations(indexes, len(repeated)):
        if not (indexes - set(subset)).issubset(keys):
            continue
        if all(
            (not text and i in keys) or similar(labels[i], text, 0.84)
            for i, text in zip(subset, marks)
        ):
            matches.append([tokens[i] for i in subset])
    return matches[0] if len(matches) == 1 else None


def _resolve(blank, solution, columns, labels, ordered, count, tessdata, budget):
    tokens = columns[0]
    destinations = columns[1] if len(columns) == 2 else []
    solved = _boxed_columns(solution, strip=True)
    if not solved or (count is not None and count != len(solved[-1])):
        return None
    filled = solved[-1]
    if destinations and len(filled) != len(destinations):
        return None
    targets = [_text(solution, box) for box in filled]
    if not all(targets):
        return None
    keys = [_lookup(labels, target) for target in targets]
    if None in keys:
        pairs = [(blank, box) for box in tokens] + [(solution, box) for box in filled]
        keys = reconcile(labels, targets, keys, captions(pairs, tessdata, budget))
    if not keys or (ordered and len(set(keys)) != len(keys)):
        return None
    if len(solved) == 1:
        if ordered and count == len(destinations) and all(b.w > solution.w * 0.6 for b in filled):
            return destinations, keys
        return None
    repeated = solved[0]
    anchors = _aligned_decks(solution, tokens, labels, repeated, keys)
    if not anchors:
        return None
    projected = _project(anchors, repeated, filled)
    if not projected:
        return None
    if destinations:
        if any(
            abs(a.y - b.y) > a.h * 0.35 or abs(a.x - b.x) > a.w * 0.1
            for a, b in zip(destinations, projected)
        ):
            return None
        if not _same_destinations(blank, solution, columns, solved):
            return None
        return destinations, keys
    if len(set(keys)) != len(keys) or (not ordered and not count):
        return None
    if any(
        rect != blank.clip(rect) or rect.left <= max(t.right for t in tokens) or _text(blank, rect)
        for rect in projected
    ):
        return None
    return projected, keys


def cards(blank: Raster, solution: Raster | None, prompt: str, *, tessdata=None, budget=None):
    columns = _boxed_columns(blank)
    if not columns:
        return None
    tokens = columns[0]
    labels = [_text(blank, box) for box in tokens]
    destinations = columns[1] if len(columns) == 2 else []
    if not all(labels) or not _unfilled(blank, destinations, labels):
        return None
    ordered = bool(SEQUENCE.search(prompt) and not UNORDERED.search(prompt))
    kind = "sequence" if ordered else "match"
    count = _requested_count(prompt)
    result = (
        _resolve(blank, solution, columns, labels, ordered, count, tessdata, budget)
        if solution
        else None
    )
    keys = []
    if result:
        if not destinations and not ordered:
            kind = "subset"
        destinations, keys = result
    if not destinations:
        return None
    return {
        "kind": kind,
        "keys": keys,
        "slots": [[blank.location(d)] for d in destinations],
        "cards": [blank.location(box) for box in tokens],
    }
