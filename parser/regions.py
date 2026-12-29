"""Bind PDF evidence to normalized local questions. Keep uncertain OCR in review."""

from __future__ import annotations

import math
import os
import re
from collections import Counter
from dataclasses import dataclass

import pymupdf

from graphics.exercise import add_exercise
from graphics.tables import borderless

from parser_normalizer.assembly import ANSWER, assemble_question_candidate
from parser_normalizer.segmentation import OPTION, EXPLICIT, QuestionCandidate

INTERACTIVE = re.compile(
    r"\b(?:hot\s*(?:spot|area)|drag\s*(?:and|&)?\s*drop|select and place|answer area|"
    r"arrastr\w*|área de respuesta|zona activa|drop.down)\b",
    re.I,
)
SOLUTION = re.compile(
    r"(?:^|\s)(?:(?:suggested|correct|final)\s+)?(?:answers?|respuestas?|soluci[oó]n)\s*:", re.I
)
MAX_OCR_REGIONS = 96
MAX_OCR_PIXELS = 120_000_000


@dataclass
class Budget:
    regions: int = MAX_OCR_REGIONS
    pixels: int = MAX_OCR_PIXELS
    graphics: int = 160_000_000


def _window(pdf, candidate, stop, *, graphical=False):
    """Cover only the interval between a question header and the first boundary."""
    marker = candidate.marker
    if not marker or not marker.bbox or (stop and not stop.bbox):
        return []
    first, last = marker.page_number, stop.page_number if stop else len(pdf)
    limit = 4 if graphical else 3
    if not first <= last < first + limit:
        return []
    includes_header = bool(candidate.blocks and candidate.blocks[0].block_id == marker.block_id)
    start = marker.bbox.y + (0 if includes_header else marker.bbox.height)
    areas = []
    for page_number in range(first, last + 1):
        page = pdf[page_number - 1]
        height, width = page.rect.height, page.rect.width
        if page.rotation or not (1 < width <= 2000 and 1 < height <= 2000):
            return []
        top = max(0, start - 1) if page_number == first else 0
        bottom = min(height, stop.bbox.y - 1) if stop and page_number == last else height
        if bottom > top + 5:
            areas.append({"page": page_number, "top": top, "bottom": bottom})
    return areas


def _geometry(pdf, number, cache):
    if number not in cache:
        page = pdf[number - 1]
        cache[number] = page.get_image_info()
    return [pymupdf.Rect(image["bbox"]) for image in cache[number]]


def _has_exhibit(pdf, areas, cache, inspect_grid):
    for area in areas:
        number = area["page"]
        page = pdf[number - 1]
        top, bottom = area["top"], area["bottom"]
        for rect in _geometry(pdf, number, cache):
            if (
                rect.y0 >= top - 2
                and rect.y1 <= bottom + 2
                and rect.height >= 30
                and rect.width >= page.rect.width * 0.18
                and rect.intersects(page.rect)
            ):
                return True
        if not inspect_grid:
            continue
        clip = pymupdf.Rect(0, top, page.rect.width, bottom)
        if borderless(page.get_text("words", clip=clip)):
            return True
        horizontal = set()
        vertical = set()
        for drawing in page.get_drawings():
            for kind, *shape in drawing["items"]:
                if kind not in {"l", "re"}:
                    continue
                if kind == "re":
                    box = shape[0]
                    if top <= box.y0 < box.y1 <= bottom and box.width > 12 and box.height > 6:
                        horizontal.update([round(box.y0), round(box.y1)])
                        vertical.update([round(box.x0), round(box.x1)])
                else:
                    a, b = shape
                    if min(a.y, b.y) < top or max(a.y, b.y) > bottom:
                        continue
                    if abs(a.y - b.y) < 1 and abs(a.x - b.x) > 36:
                        horizontal.add(round(a.y))
                    if abs(a.x - b.x) < 1 and abs(a.y - b.y) > 12:
                        vertical.add(round(a.x))
                if len(horizontal) >= 3 and len(vertical) >= 3:
                    return True
    return False


def _read_crop(pdf, areas, tessdata, budget):
    cost = sum(
        math.ceil(pdf[part["page"] - 1].rect.width * 2.5)
        * math.ceil((part["bottom"] - part["top"]) * 2.5)
        for part in areas
    )
    if cost > budget.pixels or budget.regions <= 0:
        return None
    budget.regions -= 1
    budget.pixels -= cost
    lines = []
    with pymupdf.open() as crops:
        for area in areas:
            page = pdf[area["page"] - 1]
            rect = pymupdf.Rect(0, area["top"], page.rect.width, area["bottom"])
            crop = crops.new_page(width=rect.width, height=rect.height)
            crop.show_pdf_page(crop.rect, pdf, page.number, clip=rect)
            recognized = crop.get_textpage_ocr(
                language="eng+spa", dpi=180, full=True, tessdata=tessdata
            )
            lines.extend(
                line.strip()
                for line in crop.get_text("text", textpage=recognized, sort=True).splitlines()
                if line.strip()
            )
    return lines


def _restore(pdf, candidate, q, stop, areas, tessdata, budget):
    if not tessdata or not areas or not re.fullmatch(r"[A-J]{1,6}", q["finalAnswer"] or ""):
        return
    if len(q["options"]) >= 2 or not (key := ANSWER.match(stop.text)):
        return
    if key[1].strip().upper() != q["finalAnswer"] or INTERACTIVE.search(q["questionText"]):
        return
    lines = _read_crop(pdf, areas, tessdata, budget)
    if not lines or any(EXPLICIT.match(line) or SOLUTION.search(line) for line in lines):
        return
    blocks = [stop.model_copy(update={"text": line}) for line in lines]
    recovered = assemble_question_candidate(
        QuestionCandidate(candidate.page_number, [*blocks, stop], None), ordinal=q["sourceOrdinal"]
    ).question
    if (
        recovered.needs_review
        or len(recovered.options) < 2
        or set(recovered.final_answer or "") - {","} != set(q["finalAnswer"])
    ):
        return
    stem = recovered.question_text

    def tokens(text):
        return Counter(token.casefold() for token in re.findall(r"\w{3,}", text))

    native = tokens(q["questionText"])
    recovered_tokens = tokens(stem)
    if not recovered_tokens or (native & recovered_tokens).total() < min(
        3, recovered_tokens.total()
    ):
        return
    q.update(
        questionText=stem,
        finalAnswer=recovered.final_answer,
        options=[
            {
                "label": o.label,
                "text": o.text,
                "displayOrder": o.display_order,
                "isCorrect": o.is_correct,
            }
            for o in recovered.options
        ],
        needsReview=True,
        regions=areas,
        confidenceReasons=[
            {
                "code": "region-ocr",
                "message": "Recovered options require an independent source or a manual check",
                "severity": "warning",
                "pageNumber": candidate.page_number,
            }
        ],
    )


def _answer_boundary(blocks, interactive):
    for i, block in enumerate(blocks):
        if not (ANSWER.match(block.text) or re.match(r"^(?:[-=]+>|[→⇒])", block.text)):
            continue
        if interactive and i and re.fullmatch(r"answers?|respuestas?", block.text, re.I):
            before = blocks[i - 1]
            if (
                re.fullmatch(
                    r"(?:options?|opciones|choices|actions|acciones)\s*:?", before.text, re.I
                )
                and before.page_number == block.page_number
                and before.bbox
                and block.bbox
                and abs(before.bbox.y - block.bbox.y) <= max(before.bbox.height, block.bbox.height)
                and before.bbox.x + before.bbox.width < block.bbox.x
                and any(SOLUTION.match(b.text) for b in blocks[i + 1 :])
            ):
                continue
        return block
    return None


def _enrich(pdf, candidate, q, cache, tessdata, budget, next_marker):
    warnings = {reason["code"] for reason in q["confidenceReasons"] if reason["severity"] != "info"}
    if candidate.multiple_columns:
        return
    visual = bool(warnings & {"visual-context", "case-context"})
    options_missing = "options-missing" in warnings
    if not visual and warnings and not options_missing and warnings != {"final-answer-missing"}:
        return
    blocks = candidate.blocks
    interactive = options_missing and INTERACTIVE.search(q["questionText"]) and not q["finalAnswer"]
    stop = _answer_boundary(blocks, interactive)
    if interactive:
        before = blocks[: blocks.index(stop)] if stop else blocks
        if any(
            SOLUTION.search(b.text) or re.match(r"^(?:explanation|explicación)\s*:", b.text, re.I)
            for b in before
        ):
            return
        windows = _window(pdf, candidate, stop or next_marker, graphical=True)
        if windows and add_exercise(
            pdf, candidate, q, windows, cache, stop, next_marker, warnings, budget
        ):
            return
        if windows and len(windows) <= 3 and _has_exhibit(pdf, windows, cache, True):
            q["regions"] = windows
            return
    if not visual and options_missing:
        if stop and stop.bbox and warnings <= {"options-missing", "final-answer-unmapped"}:
            _restore(pdf, candidate, q, stop, _window(pdf, candidate, stop), tessdata, budget)
        return
    first_choice = next(
        (b for b in blocks if (m := OPTION.match(b.text)) and m[1].upper() == "A"), None
    )
    end = first_choice or stop
    if (
        not end
        or not end.bbox
        or (first_choice and stop and blocks.index(stop) <= blocks.index(first_choice))
    ):
        return
    before = blocks[: blocks.index(end)]
    if not before or any(SOLUTION.search(b.text) for b in before):
        return
    areas = _window(pdf, candidate, end)
    if not areas or not _has_exhibit(pdf, areas, cache, visual):
        return
    q["regions"] = areas
    if (
        (warnings and warnings != {"visual-context"})
        or not first_choice
        or INTERACTIVE.search(q["questionText"])
        or len(q["options"]) < 2
        or not any(o["isCorrect"] for o in q["options"])
    ):
        return
    q["confidenceReasons"] = [r for r in q["confidenceReasons"] if r["code"] != "visual-context"]
    q["confidenceReasons"].append(
        {
            "code": "context-attached",
            "message": "The source exhibit is required before grading",
            "severity": "info",
            "pageNumber": candidate.page_number,
        }
    )
    q["needsReview"] = False


def _cut_off(candidate, q, pdf):
    """Discard clear end-of-file fragments while retaining open questions and missing keys."""
    if candidate.boundary or candidate.multiple_columns or not candidate.blocks:
        return False
    if (
        q.get("activity")
        or q.get("regions")
        or q["finalAnswer"]
        or q.get("explanation")
        or q.get("references")
    ):
        return False
    if candidate.answer_keys or _answer_boundary(candidate.blocks, False):
        return False
    last = candidate.blocks[-1]
    if not last.bbox or not 1 <= last.page_number <= len(pdf):
        return False
    if len(pdf) - last.page_number > 3:
        return False
    for index in range(last.page_number, len(pdf)):
        page = pdf[index]
        if page.get_text("words") or page.get_image_info() or page.get_drawings():
            return False
    page = pdf[last.page_number - 1]
    if any(
        pymupdf.Rect(item["bbox"]).y1 > last.bbox.y + last.bbox.height
        for item in page.get_image_info()
    ):
        return False
    if any(d["rect"].y1 > last.bbox.y + last.bbox.height for d in page.get_drawings()):
        return False
    if q["options"]:
        return len(q["options"]) == 1 or not q["options"][-1]["text"].strip()
    stem = q["questionText"].strip()
    if re.search(
        r"\b(?:which of the following|which of these options|cu[aá]l(?:es)? de las siguientes opciones)\b",
        stem,
        re.I,
    ):
        return (
            not any(b.page_number != last.page_number for b in candidate.blocks)
            and len(stem.splitlines()) == 1
            and not re.search(r"[:;]|\b(?:or|o)\b", stem, re.I)
        )
    if stem.endswith("?"):
        return False
    return bool(
        re.search(
            r"\b(?:the|an?|and|or|of|to|in|which|that|for|with|your|el|la|los|las|un[oa]?|de|para|que|con|y|o)\s*$|[,(/-]$",
            stem,
            re.I,
        )
        or (
            INTERACTIVE.search(stem)
            and re.search(
                r"\b(?:answer area|hot area|select and place|área de respuesta)\s*[.:]?$",
                stem,
                re.I,
            )
        )
    )


def enrich_questions(path, sources, payload):
    questions = payload["questions"]
    budget = Budget()
    images = {}
    tessdata = os.getenv("TESSDATA_PREFIX")
    discarded = []
    with pymupdf.open(path) as pdf:
        for source, q in zip(sources, questions, strict=True):
            try:
                _enrich(pdf, source, q, images, tessdata, budget, source.boundary)
                if _cut_off(source, q, pdf):
                    discarded.append(q)
            except (RuntimeError, ValueError, OverflowError, pymupdf.mupdf.FzErrorBase):
                payload["metrics"]["warnings"].append(
                    f"Page {source.page_number}: source recovery unavailable"
                )
    resolved = {
        f"Page {q['sourcePage']}: question {q['sourceOrdinal']} has no options"
        for q in questions
        if q["options"] or q in discarded
    }
    if discarded:
        questions[:] = [q for q in questions if q not in discarded]
        payload["metrics"]["warnings"].append(f"Discarded incomplete fragments: {len(discarded)}")
    payload["metrics"]["questionCount"] = len(questions)
    payload["metrics"]["warnings"] = [
        w for w in payload["metrics"]["warnings"] if w not in resolved
    ]
    payload["metrics"]["lowConfidenceCount"] = sum(q["needsReview"] for q in questions)
