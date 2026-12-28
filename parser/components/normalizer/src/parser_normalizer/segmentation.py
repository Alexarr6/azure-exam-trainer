from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field

from parser_contracts import CanonicalBlock, CanonicalDocument

EXPLICIT = re.compile(
    r"^(?:topic\s*\d+\s+)?(?:question|pregunta|ques\.?|q|no\.)\s*"
    r"(?:n[º°o]\.?\s*)?[:#.-]?\s*(\d{1,5})(?!\d)(?:\s+topic\s*\d+)?[).:\-]?(.*)$",
    re.I,
)
NUMBERED = re.compile(r"^\(?(\d{1,4})\s*[).:](?!\d)(.*)$")
OPTION = re.compile(r"^\(?([a-j])[).:\-]\s*(.*)$", re.I)
PAGE_NOISE = re.compile(
    r"^(?:\d{1,2}:\d\d\s*(?:[ap]m)?|(?:page|pág(?:ina)?\.?)?\s*\d+\s*(?:/|of|de)\s*\d+"
    r"|/?\d+/\d+(?:/\d+)?(?:,\s*\d{1,2}:\d\d\s*(?:[ap]m)?)?|[a-f0-9]{28,64})$"
    r"|^(?:topic\s+\d+(?:\s*-\s*question set\s+\d+)?|[\ue000-\uf8ff]+)$"
    r"|^(?:community vote distribution|selected answer|most voted|discussion\s+\d+ comments)\b",
    re.I,
)
KEY_HEADER = re.compile(
    r"^(?:answer key|answers|clave de respuestas|solucionario|respuestas)\s*(?::\s*(\d.*)?)?$", re.I
)
KEY_PAIR = re.compile(
    r"(?:^|[\s,;|])(\d{1,4})\s*[.):\-]?\s*([A-J](?:\s*[,/]\s*[A-J])*)(?=\s|[,;|]|$)", re.I
)


@dataclass(slots=True)
class QuestionCandidate:
    page_number: int
    blocks: list[CanonicalBlock]
    question_number: str | None
    answer_keys: list[str] = field(default_factory=list)
    ocr: bool = False
    marker: CanonicalBlock | None = None


def _header(text: str, explicit_mode: bool):
    match = EXPLICIT.match(text)
    if not match and not explicit_mode:
        match = NUMBERED.match(text)
    if not match:
        return None
    body = match[2]
    if explicit_mode and re.match(r"^\s{4,}\S", body):
        body = ""
    body = re.sub(
        r"^\s*\(\s*(?:question set|testlet|topic|section)\s*\d+\s*\)", "", body, flags=re.I
    )
    return match[1], body.strip()


DISCUSSION = re.compile(
    r"^(?:upvoted\s+\d+\s+times?|community vote distribution|discussion\s+\d+\s+comments)"
    r"|^[\ue000-\uf8ff].{0,120}(?:\bago\b|most recent|highly voted)",
    re.I,
)


def _body_blocks(
    blocks: list[CanonicalBlock], discussion: bool
) -> tuple[list[CanonicalBlock], bool]:
    """Discard comment streams in paint order before sorting overlapping layout layers."""
    body = []
    for block in blocks:
        text = block.text.strip()
        if EXPLICIT.match(text) or NUMBERED.match(text) or block.role == "question_label":
            discussion = False
        elif block.role != "footer" and DISCUSSION.match(text):
            discussion = True
        if not discussion:
            body.append(block)
    return sorted(body, key=lambda b: b.reading_order), discussion


def _clean_lines(document: CanonicalDocument) -> list[CanonicalBlock]:
    lines = []
    margins = defaultdict(set)
    edge_ids = set()
    discussion = False
    for page in sorted(document.pages, key=lambda p: p.page_number):
        blocks, discussion = _body_blocks(page.blocks, discussion)
        for block in blocks:
            for index, raw in enumerate(block.text.splitlines()):
                text = raw.strip().replace("\u00ad", "").replace("\u200b", "")
                if not text or PAGE_NOISE.match(text):
                    continue
                marker = EXPLICIT.match(text)
                if block.role in ("header", "footer") and not marker and not NUMBERED.match(text):
                    continue
                role = block.role if index == 0 else "body"
                line = block.model_copy(update={"text": text, "role": role})
                if (
                    line.bbox
                    and page.height
                    and (
                        line.bbox.y < page.height * 0.065
                        or line.bbox.y + line.bbox.height > page.height * 0.94
                    )
                    and (len(text.split()) >= 3 or text.isdigit() or text.startswith("http"))
                    and len(text) < 100
                    and not text.endswith("?")
                    and not marker
                    and not OPTION.match(text)
                    and not NUMBERED.match(text)
                ):
                    key = re.sub(r"\d+", "#", text.lower())
                    if not re.match(
                        r"^(?:correct |final )?(answer|respuesta|solution|explanation|explicación|references?)\b",
                        key,
                    ):
                        margins[key].add(page.page_number)
                        edge_ids.add(id(line))
                lines.append(line)
    output = []
    for line in lines:
        if id(line) in edge_ids and len(margins[re.sub(r"\d+", "#", line.text.lower())]) >= 3:
            continue
        if output and line.bbox and output[-1].bbox and line.page_number == output[-1].page_number:
            prev = output[-1]
            if (
                abs(prev.bbox.y - line.bbox.y) < 4
                and line.bbox.x - prev.bbox.x - prev.bbox.width > 70
            ):
                if (
                    EXPLICIT.match(prev.text)
                    and not EXPLICIT.match(line.text)
                    and not OPTION.match(line.text)
                ):
                    continue
        output.append(line)
    return output


def _answer_sheet(lines: list[CanonicalBlock]) -> dict[str, list[str]]:
    """Accept an explicit terminal answer sheet only when it contains numbered entries."""
    for index in range(len(lines) - 1, -1, -1):
        header = KEY_HEADER.match(lines[index].text)
        if not header:
            continue
        keys = defaultdict(list)
        entries = [header[1] or "", *(line.text for line in lines[index + 1 :])]
        for entry in entries:
            for n, value in KEY_PAIR.findall(entry):
                keys[n].append(value)
        if keys and not any(
            EXPLICIT.match(b.text) or OPTION.match(b.text) for b in lines[index + 1 :]
        ):
            del lines[index:]
            return keys
        break
    return {}


def _numbered_starts(lines: list[CanonicalBlock]) -> set[int]:
    """Prefer a sequence over list items, year fragments and isolated section numbers."""
    items = [
        (i, int(match[1]), match[2].strip())
        for i, b in enumerate(lines)
        if (match := NUMBERED.match(b.text))
    ]
    if len(items) >= 5:
        separators = [re.match(r"^\(?(?:\d{1,4})\s*([).:])", lines[i].text)[1] for i, _, _ in items]
        dominant = max(set(separators), key=separators.count)
        if separators.count(dominant) >= len(items) * 0.9:
            items = [entry for entry, sep in zip(items, separators) if sep == dominant]
    if not items:
        return set()
    starts = set()
    last_number = None
    for pos, (index, number, body) in enumerate(items):
        if not body and number >= 1000:
            continue
        follows = last_number is not None and number == last_number + 1
        next_numbers = [item[1] for item in items[pos + 1 : pos + 4]]
        continues = number + 1 in next_numbers
        if not follows and not continues and len(items) > 1:
            stop = items[pos + 1][0] if pos + 1 < len(items) else len(lines)
            if not any(
                OPTION.match(b.text) or re.match(r"^(?:[-=]+>|[→⇒])", b.text)
                for b in lines[index + 1 : stop]
            ):
                continue
        starts.add(index)
        last_number = number
    return starts


def segment_question_candidates(
    document: CanonicalDocument,
) -> tuple[list[QuestionCandidate], list[str]]:
    lines = _clean_lines(document)
    keys = _answer_sheet(lines)
    explicit_mode = any(EXPLICIT.match(b.text) or b.role == "question_label" for b in lines)
    numbered = set() if explicit_mode else _numbered_starts(lines)
    if (
        numbered
        and not keys
        and not any(
            OPTION.match(line.text)
            or re.search(
                r"[?¿]|(?:^|\s)(?:[-=]+>|[→⇒]|(?:answers?|respuestas?|soluci[oó]n)\s*:|\(?A[.)]\s+\S.{0,512}\s\(?B[.)]\s)",
                line.text,
                re.I,
            )
            for line in lines
        )
    ):
        numbered.clear()
    candidates = []
    warnings = []
    current = None
    ocr_pages = {p.page_number for p in document.pages if "ocr" in p.warnings}
    unreadable = sum("unreadable" in p.warnings for p in document.pages)
    if unreadable:
        warnings.append(f"Pages without readable text: {unreadable}")
    if ocr_pages:
        warnings.append(f"Pages read with OCR: {len(ocr_pages)}")
    seen = defaultdict(int)
    has_choices = False
    for index, line in enumerate(lines):
        marker = _header(line.text, explicit_mode) if explicit_mode or index in numbered else None
        if not marker and line.role == "question_label":
            marker = (None, line.text)
        if (
            not marker
            and not explicit_mode
            and line.text.endswith("?")
            and index + 1 < len(lines)
            and re.match(r"^\(?[Aa][).:]", lines[index + 1].text)
            and (not current or has_choices)
        ):
            marker = (None, line.text)
        if marker:
            number, body = marker
            current = QuestionCandidate(line.page_number, [], number, marker=line)
            has_choices = False
            candidates.append(current)
            seen[number] += 1
            if len(candidates) > 5000:
                raise ValueError("Too many question candidates")
            line = line.model_copy(update={"text": body, "role": "question_stem"})
        if current is None:
            if not index:
                warnings.append(
                    f"Page {line.page_number}: ignored block before first question marker"
                )
            continue
        if line.text:
            current.blocks.append(line)
            has_choices = has_choices or bool(OPTION.match(line.text))
        if line.page_number in ocr_pages:
            current.ocr = True
    for candidate in candidates:
        number = candidate.question_number
        if number in keys and seen[number] == 1:
            candidate.answer_keys = keys[number]
    if not candidates:
        warnings.append("No question candidates detected from canonical document")
    return candidates, warnings
