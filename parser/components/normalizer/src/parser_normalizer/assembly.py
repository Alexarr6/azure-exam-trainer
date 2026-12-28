from __future__ import annotations

import re
from dataclasses import dataclass, field

from parser_contracts import ConfidenceReason, ParsedOption, ParsedQuestion
from parser_normalizer.questions import _clean_option_text
from parser_normalizer.scoring import score_question
from parser_normalizer.segmentation import OPTION, QuestionCandidate

ANSWER = re.compile(
    r"^(?:(?:correct|final|suggested|right)\s+)?(?:answers?|respuesta(?:s)?(?:\s+correcta(?:s)?)?|"
    r"soluci[oó]n)\s*(?:[:\-]\s*|(?=[A-J]\b)|$)(.*)$",
    re.I,
)
SECTION = re.compile(
    r"^(?:(?P<explanation>explanations?(?:/references?)?|explicaci[oó]n|rationale|justificaci[oó]n)"
    r"|(?P<references>references?|references?\s+links?|sources?|referencias?|fuentes?)|"
    r"(?P<topic>topic|tema|section))\s*(?:[:\-]\s*|$)(.*)$",
    re.I,
)
INLINE_SECTION = re.compile(
    r"(?<!correct)(?<!suggested)(?<!final)\s+(?=(?:(?:correct|suggested|final)\s+)?(?:answers?|respuesta(?: correcta)?|"
    r"explanation|explicación|references?|referencias?)\s*:\s*)",
    re.I,
)
INLINE_LABEL = re.compile(r"(?<!\S)\(?([A-J])[).:]\s+", re.I)
VISUAL = re.compile(
    r"\b(?:hot\s*spot|drag\s*(?:and|&)?\s*drop|hot area|answer area|select and place|"
    r"exhibit|screenshot|(?:following|provided|attached) (?:diagram|table|illustration|figure|image|chart)|"
    r"shown (?:below|in the (?:table|diagram|figure))|(?:table|diagram|chart|image|figure) (?:above|below)|arrastr(?:a|ar|e) y (?:soltar|suelta)|drop.down (?:menus?|lists?)|"
    r"(?:siguiente|la) (?:tabla|imagen|figura|captura|gráfic[oa]|diagrama)|área de respuesta)\b",
    re.I,
)
VOTE = re.compile(r"^(?:[A-J]{1,6}\s*\(\s*\d+(?:\.\d+)?\s*%\s*\)\s*)+$", re.I)
COUNTS = {
    word: i
    for series in (
        "two three four five six seven eight nine ten",
        "dos tres cuatro cinco seis siete ocho nueve diez",
    )
    for i, word in enumerate(series.split(), 2)
}
COMMAND = (
    r"(?:(?:select|choose|pick)(?: the| exactly)?|"
    r"(?:elige|elija|seleccion[ae]|marc[ae])(?: las| los| exactamente)?)"
)
NUMBER = r"(?:" + "|".join(COUNTS) + r"|10|[2-9])"
COUNT = re.compile(rf"\b(?:{COMMAND}|which|qué)\s+({NUMBER})\b", re.I)
INSTRUCTION = re.compile(
    rf"{COMMAND}\s+{NUMBER}\b(?: (?:correct )?(?:answers|choices|options)|"
    r" (?:respuestas|opciones)(?: correctas)?)?[.!]?",
    re.I,
)
TRAILING_NOTE = re.compile(r"\s+(\([^()]+\)[.!]?)$")


def _instruction(line: str) -> bool:
    return bool(INSTRUCTION.fullmatch(line.strip("(). !")))


def requested_counts(stem: str) -> set[int]:
    """Collect all explicit arity constraints before accepting a complete solution."""
    return {int(word) if word.isdigit() else COUNTS[word] for word in COUNT.findall(stem.lower())}


@dataclass(slots=True)
class AssembledQuestion:
    question: ParsedQuestion
    warnings: list[str]


@dataclass
class Parts:
    stem: list[str] = field(default_factory=list)
    options: list[tuple[str, list[str]]] = field(default_factory=list)
    answers: list[str] = field(default_factory=list)
    explanation: list[str] = field(default_factory=list)
    references: list[str] = field(default_factory=list)
    topic: str | None = None
    reasons: dict[str, str] = field(default_factory=dict)


def _join(lines: list[str]) -> str:
    result = []
    for line in lines:
        if result and result[-1].endswith("-") and not result[-1].endswith(" -"):
            result[-1] += line
        elif line:
            result.append(line)
    return " ".join(result).strip()


def _split_options(text: str) -> list[str]:
    matches = list(INLINE_LABEL.finditer(text))
    if len(matches) < 2 or any(
        ord(b[1].upper()) != ord(a[1].upper()) + 1 for a, b in zip(matches, matches[1:])
    ):
        return [text]
    offsets = [0, *(m.start() for m in matches if m.start()), len(text)]
    return [text[start:end].strip() for start, end in zip(offsets, offsets[1:])]


def _parts(candidate: QuestionCandidate) -> Parts:
    parts = Parts(answers=candidate.answer_keys.copy())
    mode = "stem"
    for block in candidate.blocks:
        for line in INLINE_SECTION.split(" ".join(block.text.split())):
            if not line or VOTE.fullmatch(line) or re.match(r"^show suggested answer", line, re.I):
                continue
            if re.match(
                r"^(?:discussion\b|comments?\s*\(\d+|community vote distribution)", line, re.I
            ):
                mode = "ignore"
                continue
            arrow = re.match(r"^(?:[-=]+>|[→⇒])\s*(.*)$", line)
            if arrow:
                parts.answers.append(arrow[1])
                mode = "answered"
                continue
            section = SECTION.match(line)
            if section and mode == "stem" and section["references"] is not None:
                section = None
            if section and not parts.stem and not parts.options:
                continue
            if section:
                line = section[4].strip()
                if section["topic"] is not None:
                    if line and line.lower() != "(none)":
                        parts.topic = line
                    continue
                mode = "references" if section["references"] is not None else "explanation"
                if not line:
                    continue
            answer = ANSWER.match(line) if not section else None
            if answer and mode not in ("ignore", "references", "explanation"):
                if answer[1]:
                    parts.answers.append(answer[1].strip())
                mode = "answered" if answer[1] else "key"
                continue
            if mode == "key" and re.fullmatch(r"[A-J][A-J ,/+&;]*[.]?", line, re.I):
                parts.answers.append(line)
                mode = "answered"
                continue
            if mode in ("explanation", "references", "answered", "key") and line.startswith(
                ("https://", "http://")
            ):
                mode = "references"
            if mode == "references":
                if (
                    parts.references
                    and parts.references[-1].endswith(("-", "/", "=", "?", "&"))
                    and not line.startswith("http")
                    and " " not in line
                ):
                    parts.references[-1] += line
                else:
                    parts.references.append(line)
            elif mode == "explanation":
                parts.explanation.append(line)
            elif mode != "ignore":
                for fragment in _split_options(line):
                    match = OPTION.match(fragment)
                    if (
                        match
                        and (match[1].upper() == "A" or mode == "options")
                        and (mode in ("stem", "options") or not parts.options)
                    ):
                        if mode in ("key", "answered"):
                            parts.reasons["early-answer"] = "Answer precedes the options"
                        value = match[2].strip()
                        note = TRAILING_NOTE.search(value)
                        if parts.options and note and _instruction(note[1]):
                            parts.stem.append(note[1])
                            value = value[: note.start()]
                        parts.options.append((match[1].upper(), [value]))
                        mode = "options"
                    elif mode == "options":
                        if len(parts.options) >= 2 and _instruction(fragment):
                            parts.stem.append(fragment)
                        else:
                            parts.options[-1][1].append(fragment)
                    elif mode == "stem":
                        parts.stem.append(fragment)
                    elif mode in ("key", "answered"):
                        parts.explanation.append(fragment)
                        mode = "explanation"
    return parts


def _labels(value: str, options: list[ParsedOption]) -> tuple[str, ...]:
    """Accept an exact answer text or an unambiguous set of explicit option labels."""
    value = value.strip().strip("(). ").upper()
    exact = [option.label for option in options if option.text.strip(" .").upper() == value]
    annotated = re.fullmatch(r"([A-J])[.):\-]\s+(.+)", value)
    if annotated:
        return (
            (annotated[1],)
            if any(
                o.label == annotated[1] and o.text.strip(" .").upper() == annotated[2]
                for o in options
            )
            else ()
        )
    if len(exact) == 1:
        if len(value) == 1 and value != exact[0] and any(o.label == value for o in options):
            return ()
        return tuple(exact)
    value = re.sub(r"\s+(?:AND|Y)\s+", ",", value)
    if not re.fullmatch(r"[A-J](?:[\s,;/+&]*[A-J]){0,9}", value):
        return ()
    labels = re.findall("[A-J]", value)
    return tuple(sorted(labels)) if len(set(labels)) == len(labels) else ()


def assemble_question_candidate(candidate: QuestionCandidate, *, ordinal: int) -> AssembledQuestion:
    parts = _parts(candidate)
    stem = _join(parts.stem)
    options = [
        ParsedOption(label=label, text=_clean_option_text(_join(lines), label), display_order=index)
        for index, (label, lines) in enumerate(parts.options, 1)
    ]
    keys = {_labels(answer, options) for answer in parts.answers}
    labels = next(iter(keys)) if len(keys) == 1 else ()
    if len(keys) > 1:
        parts.reasons["conflicting-keys"] = "Multiple answer keys disagree"
    if options and parts.answers and not labels:
        parts.reasons["ambiguous-key"] = "The recorded answer is not an unambiguous selection"
    if options and (
        any(not o.text for o in options)
        or [o.label for o in options] != list("ABCDEFGHIJ"[: len(options)])
        or len({o.text.casefold() for o in options}) != len(options)
    ):
        parts.reasons["ambiguous-options"] = "Missing, duplicate or out-of-order options"
    if re.search(r"\bcase study\b|\bcaso práctico\b", stem, re.I):
        parts.reasons["case-context"] = "Check the source for shared case material"
    if VISUAL.search(stem):
        parts.reasons["visual-context"] = (
            "Check the original page for a diagram, table or interactive exercise"
        )
    if re.search(r"\b(?:answer|respuesta|explicaci[oó]n|explanation|reference)\s*:", stem, re.I):
        parts.reasons["metadata-leak"] = "The prompt may include solution text"
    if candidate.ocr:
        parts.reasons["ocr"] = "Text was recognized from an image"
    expected = requested_counts(stem)
    if expected and expected != {len(labels)}:
        parts.reasons["selection-count"] = "The answer count differs from the prompt"
    valid = bool(labels) and set(labels).issubset({option.label for option in options})
    for option in options:
        option.is_correct = valid and option.label in labels
        option.text = _clean_option_text(option.text, option.label, set(labels))
    final_answer = ",".join(labels) or None
    if not options and parts.answers:
        if len(set(parts.answers)) > 1:
            parts.reasons["conflicting-keys"] = "Open answer values disagree"
        final_answer = " ".join(parts.answers).strip() or None
    explanation = _join(parts.explanation) or None
    confidence, reasons, review = score_question(
        source_page=candidate.page_number,
        question_text=stem,
        options=options,
        final_answer=final_answer,
        explanation=explanation,
        references=parts.references,
        spans_multiple_blocks=len(candidate.blocks) > 1,
    )
    for code, message in parts.reasons.items():
        reasons.append(
            ConfidenceReason(
                code=code, message=message, severity="warning", page_number=candidate.page_number
            )
        )
    return AssembledQuestion(
        question=ParsedQuestion(
            source_page=candidate.page_number,
            source_ordinal=ordinal,
            question_text=stem,
            options=options,
            final_answer=final_answer,
            explanation=explanation,
            references=parts.references,
            parse_confidence=min(confidence, 0.8) if parts.reasons else confidence,
            confidence_reasons=reasons,
            needs_review=review or bool(parts.reasons),
            topic=parts.topic,
        ),
        warnings=[]
        if options
        else [f"Page {candidate.page_number}: question {ordinal} has no options"],
    )
