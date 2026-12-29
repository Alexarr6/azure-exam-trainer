"""Locate an exercise and its answer on opposite sides of a printed solution label."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass

import pymupdf

from parser_normalizer.assembly import requested_counts

from .cards import cards
from .grid import matrix
from .menu import menus
from .raster import MAX_PIXELS, Raster

PLACEMENT = re.compile(r"\b(?:drag|arrastr\w*|select and place)\b", re.I)


@dataclass(frozen=True)
class Figure:
    page: int
    rect: pymupdf.Rect
    width: int
    height: int

    def window(self):
        return {
            "page": self.page,
            "left": self.rect.x0,
            "top": self.rect.y0,
            "right": self.rect.x1,
            "bottom": self.rect.y1,
        }

    def raster(self, pdf):
        page = pdf[self.page - 1]
        target = pymupdf.Rect(0, 0, self.width, self.height)
        transform = self.rect.torect(target)
        return Raster(page.get_pixmap(matrix=transform, clip=self.rect, alpha=False, annots=False))


def _figures(pdf, areas, cache):
    figures = []
    for area in areas:
        number = area["page"]
        page = pdf[number - 1]
        if page.rotation or not (1 < page.rect.width <= 2000 and 1 < page.rect.height <= 2000):
            return []
        if number not in cache:
            cache[number] = page.get_image_info()
        for info in cache[number]:
            rect = pymupdf.Rect(info["bbox"])
            if (
                rect.y0 < area["top"] - 1
                or rect.y1 > area["bottom"] + 1
                or rect.width < page.rect.width * 0.18
                or rect.height < 30
                or not page.rect.contains(rect)
                or info["width"] < 80
                or info["height"] < 30
            ):
                continue
            figures.append(Figure(number, rect, info["width"], info["height"]))
    if len(figures) > 160:
        return []
    visible = [
        f
        for f in figures
        if not any(
            g.page == f.page
            and f.rect.contains(g.rect)
            and f.rect.get_area() > g.rect.get_area() * 1.15
            for g in figures
        )
    ]
    return sorted(visible, key=lambda figure: (figure.page, figure.rect.y1, -figure.rect.width))


def _answer_window(pdf, stop, following):
    if not stop or not stop.bbox or (following and not following.bbox):
        return []
    first, last = stop.page_number, following.page_number if following else len(pdf)
    if not first <= last <= first + 2:
        return []
    return [
        {
            "page": page,
            "top": stop.bbox.y + stop.bbox.height if page == first else 0,
            "bottom": following.bbox.y if following and page == last else pdf[page - 1].rect.height,
        }
        for page in range(first, last + 1)
    ]


def _recognize(pdf, blank, solved, prompt, budget):
    figures = [blank, solved] if solved else [blank]
    cost = sum((r.width + 2) * (r.height + 2) for r in figures)
    if any((r.width + 2) * (r.height + 2) > MAX_PIXELS for r in figures) or budget.graphics < cost:
        return None
    budget.graphics -= cost
    source = blank.raster(pdf)
    target = solved.raster(pdf) if solved else None
    if PLACEMENT.search(prompt):
        form = cards(source, target, prompt, tessdata=os.getenv("TESSDATA_PREFIX"), budget=budget)
    else:
        form = matrix(source, target) or menus(source, target)
    if form:
        form["sketch"] = source.sketch()
    return form


def _assign(q, form):
    cards = form["cards"]
    count = len(cards) or max(map(len, form["slots"]))
    keys = form["keys"]
    title = "Card" if cards else "Column" if form["kind"] == "grid" else "Option"
    q["options"] = [
        {
            "text": f"{title} {i + 1}",
            "label": chr(65 + i),
            "displayOrder": i + 1,
            "isCorrect": i in keys,
        }
        for i in range(count)
    ]
    if not keys:
        return
    q["needsReview"] = False
    q["finalAnswer"] = ",".join(chr(65 + i) for i in keys)
    q["confidenceReasons"] = [
        {
            "code": "paired-controls",
            "message": "Printed controls and solution marks agree",
            "severity": "info",
            "pageNumber": form["blank"]["page"],
        }
    ]


def add_exercise(pdf, candidate, q, areas, cache, stop, next_marker, warnings, budget):
    """Use only the last blank figure and a single bounded answer figure."""
    figures = _figures(pdf, areas, cache)
    if not figures:
        return False
    blank = figures[-1]
    following = next_marker
    if stop:
        index = candidate.blocks.index(stop)
        if index + 1 < len(candidate.blocks):
            following = candidate.blocks[index + 1]
    answers = _figures(pdf, _answer_window(pdf, stop, following), cache)
    solved = answers[0] if len(answers) == 1 else None
    form = _recognize(pdf, blank, solved, q["questionText"], budget)
    if not form:
        form = {"kind": "image", "slots": [], "cards": [], "keys": []}
    form["blank"] = blank.window()
    if solved:
        form["solved"] = solved.window()
    q["activity"] = form
    prefix = [dict(area) for area in areas if area["page"] <= blank.page]
    if prefix and prefix[-1]["page"] == blank.page:
        prefix[-1]["bottom"] = min(prefix[-1]["bottom"], blank.rect.y0)
    prefix = [area for area in prefix if area["bottom"] > area["top"] + 5]
    if len(prefix) > 3:
        last = prefix[-1]
        page = pdf[last["page"] - 1]
        clip = pymupdf.Rect(0, last["top"], page.rect.width, last["bottom"])
        if (
            last["bottom"] <= page.rect.height * 0.1
            and not page.get_text("words", clip=clip)
            and not any(
                f.page == last["page"] and f.rect.intersects(clip) and f != blank for f in figures
            )
            and not any(d["rect"].intersects(clip) for d in page.get_drawings())
        ):
            prefix.pop()
        else:
            warnings.add("context-overflow")
            q["confidenceReasons"].append(
                {
                    "code": "context-overflow",
                    "message": "Read the full source for additional context",
                    "severity": "warning",
                    "pageNumber": blank.page,
                }
            )
            q["needsReview"] = True
            prefix = prefix[:3]
    if prefix and (
        form["kind"] == "image"
        or len(figures) > 1
        or any(b.page_number < blank.page for b in candidate.blocks)
    ):
        q["regions"] = prefix
    if form["kind"] != "image":
        resolved = {"visual-context", "options-missing", "final-answer-missing"}
        if (
            form["cards"]
            and form["keys"]
            and requested_counts(q["questionText"]) == {len(form["keys"])}
        ):
            resolved.add("selection-count")
        if warnings - resolved or not solved:
            form["keys"] = []
        _assign(q, form)
    return True
