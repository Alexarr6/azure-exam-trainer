"""Recover ungraded practice surfaces. Never inspect a solved figure or infer an answer."""

from __future__ import annotations

import re
from statistics import median

from parser_normalizer.assembly import requested_counts

from .cards import SEQUENCE, UNORDERED, _boxed_columns
from .exercise import PLACEMENT
from .menu import _cells, _frames
from .raster import Box
from .transcribe import lines, read_strips, words_for


def _movable(image, prompt):
    columns = _boxed_columns(image)
    if not columns:
        return
    tokens = columns[0]
    boxes = [b.grow(-max(2, round(b.h * 0.06))) for b in tokens]
    captions = read_strips(image, boxes)
    if not all(captions) or len(set(captions)) != len(tokens):
        return
    ordered = SEQUENCE.search(prompt) and not UNORDERED.search(prompt)
    requested = requested_counts(prompt)
    if len(requested) > 1:
        return
    if len(columns) == 2:
        destinations = columns[1]
        cut = max(b.right for b in tokens) + 2
        names = read_strips(image, [Box(cut, b.top, b.left - 1, b.bottom) for b in destinations])
        return {"kind": "sequence" if ordered else "match", "rows": names, "choices": [captions]}
    count = next(iter(requested), None)
    if not count and re.search(
        r"\b(?:the correct option|one (?:card|option)|una (?:tarjeta|opción)|la opción correcta)\b",
        prompt,
        re.I,
    ):
        count = 1
    if not count and ordered:
        count = len(tokens)
    if not count or count > len(tokens):
        return
    return {
        "kind": "sequence" if ordered else "subset",
        "rows": [""] * count,
        "choices": [captions],
    }


def _header_grid(words, image):
    for i, group in enumerate(words):
        if len(group) < 2:
            continue
        first, second = group[-2:]
        pair = tuple(w[4].lower().strip(".:|") for w in (first, second))
        if pair not in {
            ("yes", "no"),
            ("no", "yes"),
            ("true", "false"),
            ("false", "true"),
            ("sí", "no"),
            ("si", "no"),
            ("verdadero", "falso"),
        }:
            continue
        start = first[0] - (second[0] - first[0]) * 0.22
        if start < image.w * 0.33:
            continue
        labels = []
        for row in words[i + 1 :]:
            label = [w for w in row if (w[0] + w[2]) / 2 < start]
            if not label:
                continue
            if (
                len(label) == len(row)
                and len(labels) > 0
                and row[0][1] - labels[-1].bottom < (row[0][3] - row[0][1]) * 0.55
            ):
                labels[-1] = labels[-1].union(
                    Box(0, round(row[0][1]), round(start), round(max(w[3] for w in label) + 2))
                )
                continue
            labels.append(
                Box(
                    0,
                    round(min(w[1] for w in label) - 2),
                    round(start),
                    round(max(w[3] for w in label) + 2),
                )
            )
        if not 2 <= len(labels) <= 24:
            continue
        captions = read_strips(image, labels)
        if all(captions):
            return {"kind": "grid", "rows": captions, "choices": [[first[4], second[4]]]}


def _bands(image, rect):
    """Split unruled lists at white gaps and ignore an empty dropdown header."""
    if cells := _cells(image, rect):
        return [cell.grow(-max(3, round(cell.h * 0.12))) for cell in cells]
    margin = max(4, round(rect.w * 0.008))
    extent = Box(rect.left + margin, rect.top + 2, rect.right - margin, rect.bottom - 2)
    if extent.w < 15:
        return []
    vertical = [
        i
        for i, column in enumerate(zip(*image.rows(extent)))
        if sum(v < 150 for v in column) > extent.h * 0.68
        and (i < extent.w * 0.1 or i > extent.w * 0.72)
    ]
    extent = Box(
        extent.left + max((v + 1 for v in vertical if v < extent.w * 0.1), default=0),
        extent.top,
        extent.left + min((v for v in vertical if v > extent.w * 0.72), default=extent.w),
        extent.bottom,
    )
    runs = []
    for y, row in enumerate(image.rows(extent), extent.top):
        values = row[: round(0.70 * len(row))]
        ink = sum(v < 185 for v in values)
        if ink > len(values) * 0.82:
            ink = sum(v > 170 for v in values)
        if not 1 <= ink <= len(values) * 0.7:
            continue
        if not runs or runs[-1][-1] + 2 < y:
            runs.append([])
        runs[-1].append(y)
    solid = [run for run in runs if run[-1] - run[0] >= 3]
    if not 2 <= len(solid) <= 10:
        return []
    height = median(run[-1] - run[0] + 1 for run in solid)
    if any(len(run) < height * 0.45 or len(run) > height * 1.65 for run in solid):
        return []
    distance = [b[0] - a[0] for a, b in zip(solid, solid[1:])]
    if any(not median(distance) * 0.68 <= step <= median(distance) * 1.48 for step in distance):
        return []
    return [
        Box(extent.left, max(extent.top, run[0] - 3), extent.right, min(extent.bottom, run[-1] + 4))
        for run in solid
    ]


def menu_context(words, frames, labels):
    """Replace printed dropdowns with numbered positions, preserving surrounding statements."""
    inline = any(abs(a.top - b.top) < 10 for a, b in zip(frames, frames[1:]))
    if all(labels) and not inline:
        return
    sizes = [w[3] - w[1] for row in words for w in row]
    height = max(6, median(sizes)) if sizes else 12
    if inline:
        edges = [
            w
            for row in words
            for w in row
            if frames[0].top - height * 1.6 <= (w[1] + w[3]) / 2 <= frames[0].top + height
            and not any(b.left <= (w[0] + w[2]) / 2 <= b.right for b in frames)
        ]
        if edges:
            y = round(median(w[1] for w in edges))
            frames = [
                Box(b.left, y, b.right, b.bottom) if abs(b.top - y) <= height * 1.8 else b
                for b in frames
            ]
    outside = [
        w
        for row in words
        for w in row
        if not any(
            b.left - 2 <= (w[0] + w[2]) * 0.5 <= b.right + 2
            and b.top - 2 <= (w[1] + w[3]) * 0.5 <= b.bottom + 2
            for b in frames
        )
    ]
    if not outside:
        return
    height = max(6, median(w[3] - w[1] for w in outside))
    for i, frame in enumerate(frames):
        top = frame.top if inline else frame.top + height * 0.25
        outside.append((frame.left, top, frame.right, top + height, f"[[{i + 1}]]"))
    body = []
    left = min(w[0] for w in outside)
    for row in lines(outside):
        value = " ".join(w[4] for w in row).strip()
        if re.fullmatch(r"(?:answer area|hot area|área de respuesta)\s*:?", value, re.I):
            continue
        indent = min(24, round((row[0][0] - left) / height))
        body.append(" " * indent + value)
    text = "\n".join(body)
    if len(text) <= 4200 and len(re.findall(r"\w", re.sub(r"\[\[\d+\]\]", "", text))) >= 5:
        return text


def _extended_frames(image):
    """Some dropdown arrows extend beyond the right edge of the options."""
    for box in image.connected(re.compile(rb"[\x00-\xcd]+")):
        if not (box.w >= 24 and box.h >= 45 and image.w * 0.055 <= box.w <= image.w * 0.75):
            continue
        rows = list(image.rows(box))
        if max(sum(v < 205 for v in row) for row in rows[:4]) < box.w * 0.8:
            continue
        bars = [i for i, line in enumerate(zip(*rows)) if sum(v < 205 for v in line) > box.h * 0.76]
        if not bars or bars[0] > box.w * 0.07 or not box.w * 0.63 <= bars[-1] < box.w * 0.95:
            continue
        if max(sum(v < 205 for v in row) for row in rows[-4:]) >= bars[-1] * 0.8:
            yield box


def _loose_lists(image, words=None):
    all_frames = []
    for soft, pale in ((False, 205), (True, 235), (True, 241), (True, 246)):
        for rect in _frames(image, soft, minimum_width=0.06, pale=pale):
            if rect.h < 25 or (rect.w > 0.94 * image.w and rect.h > 0.9 * image.h):
                continue
            if any(
                abs(old.x - rect.x) < 0.14 * rect.w and abs(old.y - rect.y) < 0.25 * rect.h
                for old in all_frames
            ):
                continue
            if _bands(image, rect):
                all_frames.append(rect)
    for rect in _extended_frames(image):
        if not any(
            abs(r.x - rect.x) < 0.2 * rect.w and abs(r.y - rect.y) < 0.25 * rect.h
            for r in all_frames
        ) and _bands(image, rect):
            all_frames.append(rect)
    if not 1 <= len(all_frames) <= 10:
        return
    frames = sorted(all_frames, key=lambda r: (round(r.top / 10), r.left))
    groups = [_bands(image, frame) for frame in frames]
    labels = []
    for frame, group in zip(frames, groups, strict=True):
        nearest = max(
            (
                r.right
                for r in frames
                if r.right < frame.left and r.top < frame.bottom and r.bottom > frame.top
            ),
            default=0,
        )
        floor = max((r.bottom for r in frames if r.bottom <= frame.top), default=0)
        first = group[0]
        if not nearest and frame.left > image.w * 0.55:
            labels.append(
                Box(0, max(floor, first.top - round(2.15 * first.h)), frame.left - 3, frame.bottom)
            )
            continue
        labels.append(
            Box(
                nearest,
                max(floor, round(first.top - first.h * 2.1)),
                frame.left - 1,
                round(first.top + first.h * 0.6),
            )
        )
    values = read_strips(image, labels + [box for group in groups for box in group])
    index = len(labels)
    choices = []
    for group in groups:
        options = values[index : index + len(group)]
        digits = [bool(re.match(r"^\d+(?:\s|$)", value)) for value in options]
        if words and len(options) >= 3 and digits.count(False) == 1:
            i = digits.index(False)
            field = group[i]
            matches = [
                w[4]
                for row in words
                for w in row
                if field.left <= (w[0] + w[2]) / 2 <= field.right
                and field.top <= (w[1] + w[3]) / 2 <= field.bottom
            ]
            candidate = " ".join(matches)
            if (
                re.match(r"^\d+(?:\s|$)", candidate)
                and candidate.split()[1:] == options[i].split()[1:]
                and read_strips(image, group)[i] == candidate
            ):
                options[i] = candidate
        if len(options) != len(group) or not all(options) or len(set(options)) != len(options):
            return
        choices.append(options)
        index += len(group)
    names = [
        re.sub(r"^(?:answer area|hot area|área de respuesta)\s*:?\s*", "", text, flags=re.I)
        for text in values[: len(labels)]
    ]
    result = {"kind": "menu", "rows": names, "choices": choices}
    if words and (context := menu_context(words, frames, names)):
        result["context"] = context
    return result


def _checkboxes(image):
    """Require repeated square borders, adjacent captions and a consistent baseline."""
    boxes = []
    for b in image.connected(re.compile(rb"[\x00-\xdb]+")):
        if not 9 <= b.h <= 48 or not 0.88 <= b.w / b.h <= 1.14:
            continue
        rows = list(image.rows(b))
        cols = list(zip(*rows))
        band = max(2, round(b.h * 0.2))
        if all(
            max(sum(v < 219 for v in r) for r in strip) >= b.h * 0.72
            for strip in (rows[:band], rows[-band:], cols[:band], cols[-band:])
        ):
            boxes.append(b)
        if len(boxes) > 80:
            return
    if len(boxes) < 3:
        return
    pitch = median(b.h for b in boxes)
    groups = []
    for b in sorted(boxes, key=lambda box: (box.y, box.left)):
        if abs(b.h - pitch) > pitch * 0.22:
            continue
        if not groups or abs(b.y - groups[-1][0].y) > pitch * 0.3:
            groups.append([])
        groups[-1].append(b)
    if not groups or len(groups) > 24 or not any(2 <= len(g) <= 16 for g in groups):
        return
    cells = []
    for group in groups:
        group.sort(key=lambda box: box.left)
        first = group[0]
        if len(group) > 16 or abs(first.left - groups[0][0].left) > pitch:
            return
        cells.append(Box(first.left - 2, first.top - round(pitch * 1.35), image.w, first.top - 1))
        for i, b in enumerate(group):
            right = group[i + 1].left - 1 if i + 1 < len(group) else image.w
            if right - b.right < pitch * 0.65:
                return
            cells.append(Box(b.right + 1, b.top - 2, right, b.bottom + 3))
    values = read_strips(image, cells)
    if len(values) != len(cells):
        return
    index = 0
    titles = []
    choices = []
    for group in groups:
        titles.append(re.sub(r"\s*[©ⓘ(]\s*$", "", values[index]))
        labels = values[index + 1 : index + 1 + len(group)]
        if len(set(labels)) != len(labels) or not all(labels):
            return
        choices.append(labels)
        index += len(group) + 1
    if not any(titles) and len(groups) > 1:
        return
    return {"kind": "checks", "rows": titles, "choices": choices}


def _action_rows(words, width, prompt):
    """Recognize a vertical set of selectable rows ending in aligned disclosure icons."""
    counts = requested_counts(prompt)
    if len(counts) != 1 or min(counts) < 2:
        return
    icons = []
    captions = []
    for i, row in enumerate(words):
        icon = row[-1]
        if icon[0] < width * 0.84 or icon[2] - icon[0] > width * 0.08 or len(icon[4]) > 2:
            continue
        label = row[:-1]
        if not label and i and 0 <= icon[1] - words[i - 1][0][1] <= (icon[3] - icon[1]) * 1.5:
            label = words[i - 1]
        if not label or label[-1][2] > icon[0] - width * 0.16 or label[0][0] > width * 0.3:
            continue
        title = " ".join(w[4] for w in label)
        title = re.sub(r"\s+(?:[@©ⓘ]|\d\))$", "", title)
        if not title.isprintable() or not any(c.isalpha() for c in title):
            continue
        icons.append(icon)
        captions.append(title)
    if not min(counts) < len(captions) <= 16 or len(set(captions)) != len(captions):
        return
    if sum(w[4] in {">", "›", "»", "→"} for w in icons) < max(2, len(icons) * 0.6):
        return
    if max(w[0] for w in icons) - min(w[0] for w in icons) > width * 0.05:
        return
    return {"kind": "checks", "rows": [""], "choices": [captions]}


def rehearse(image, prompt):
    """Use text alternatives when the printed layout is insufficient to identify every slot."""
    if PLACEMENT.search(prompt) and (deck := _movable(image, prompt)):
        return deck
    words = lines(words_for(image))
    if not words:
        return
    if not PLACEMENT.search(prompt):
        grid = _header_grid(words, image)
        if grid:
            return grid
        if checks := _checkboxes(image):
            return checks
        if choices := _action_rows(words, image.w, prompt):
            return choices
        if menu := _loose_lists(image, words):
            counts = requested_counts(prompt)
            if len(menu["rows"]) != 1 or not counts or min(counts) <= 1:
                return menu
    text = [" ".join(w[4] for w in row).strip() for row in words]
    text = [
        line
        for line in text
        if not re.fullmatch(r"(?:answer area|hot area|área de respuesta)\s*:?", line, re.I)
    ]
    if not text or len(text) > 80 or sum(map(len, text)) > 4200:
        return
    return {"kind": "words", "rows": text, "choices": []}
