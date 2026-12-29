"""Locate a missing blank form in an older library entry without reindexing it."""

from __future__ import annotations

import re
from dataclasses import dataclass

from parser_extractor.local_layout import _lines
from parser_normalizer.assembly import ANSWER
from parser_normalizer.segmentation import EXPLICIT, NUMBERED, _header

from .exercise import _figures

END = re.compile(
    r"^(?:[-=]+>|[→⇒]|(?:explanation|solution|soluci[oó]n|explicaci[oó]n|"
    r"references?|referencias?|show suggested answer|discussion)\b)|"
    r"\b(?:correct answer|answer|respuesta)\s*:",
    re.I,
)


@dataclass(frozen=True)
class Line:
    page: int
    top: float
    bottom: float
    text: str


def _page_lines(page):
    if page.rotation or not (1 < page.rect.width <= 2000 and 1 < page.rect.height <= 2000):
        raise ValueError("Invalid source page")
    words = page.get_text("words")
    if len(words) > 4000:
        raise ValueError("Page too dense")
    return [
        Line(page.number + 1, top, bottom, text.strip())
        for _, top, _, bottom, text in sorted(_lines(words), key=lambda row: (row[1], row[0]))
        if text.strip()
    ]


def _compact(text):
    return "".join(c for c in text.casefold() if c.isalnum())


def _anchor(lines, prompt):
    expected = _compact(prompt)[:96]
    if len(expected) < 16:
        return
    matches = []
    for index, line in enumerate(lines):
        if not (match := _header(line.text, bool(EXPLICIT.match(line.text)))):
            continue
        opening = [match[1]]
        for other in lines[index + 1 : index + 15]:
            if abs(other.top - line.top) < 3:
                continue
            if EXPLICIT.match(other.text) or ANSWER.match(other.text) or END.search(other.text):
                break
            opening.append(other.text)
        sample = _compact(" ".join(opening))[:96]
        if len(sample) >= 16 and (expected.startswith(sample) or sample.startswith(expected)):
            matches.append(line)
    if len(matches) == 1:
        return matches[0]


def locate_blank(pdf, first, prompt):
    """Match the stored stem once and require a printed boundary before choosing a figure."""
    if not first or not 1 <= first <= len(pdf):
        return []
    lines = _page_lines(pdf[first - 1])
    marker = _anchor(lines, prompt)
    if not marker:
        return []
    areas = []
    for page_no in range(first, min(len(pdf) + 1, first + 4)):
        page = pdf[page_no - 1]
        if page_no != first:
            lines = _page_lines(page)
        top = marker.bottom if page_no == first else 0
        stop = None
        for line in lines:
            if page_no == first and line.top <= marker.top + 3:
                continue
            if EXPLICIT.match(line.text) or NUMBERED.match(line.text):
                return []
            if ANSWER.match(line.text) or END.search(line.text):
                stop = line
                break
        bottom = stop.top - 1 if stop else page.rect.height
        if bottom > top + 5:
            areas.append({"page": page_no, "top": top, "bottom": bottom})
        if stop:
            if not ANSWER.match(stop.text):
                return []
            return _figures(pdf, areas, {})
    return []
