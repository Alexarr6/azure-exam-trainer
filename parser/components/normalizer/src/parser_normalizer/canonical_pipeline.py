from __future__ import annotations

import re
from dataclasses import dataclass

from parser_contracts import (
    CanonicalBlock,
    CanonicalDocument,
    ParseMetrics,
    ParsedDocument,
    ParsedOption,
    ParsedQuestion,
)
from parser_normalizer.questions import (
    EXPLANATION_RE,
    FINAL_ANSWER_RE,
    INLINE_FINAL_ANSWER_RE,
    REFERENCES_RE,
    TOPIC_RE,
    _extract_inline_options,
)

QUESTION_START_RE = re.compile(r"(?im)^\s*(?:question\s+)?(?P<number>\d+)[\).:-]?\s*(?P<body>.*)$")
OPTION_RE = re.compile(r"(?im)^\s*(?P<label>[A-D])[\).:-]\s*(?P<body>.+)$")
CHROME_PATTERNS = [
    re.compile(r"(?i)^https?://www\.examtopics\.com/"),
    re.compile(r"(?i)^community vote distribution"),
    re.compile(r"^\d+\/\d+$"),
]


@dataclass(slots=True)
class QuestionCandidate:
    page_number: int
    blocks: list[CanonicalBlock]
    question_number: str | None


@dataclass(slots=True)
class AssembledQuestion:
    question: ParsedQuestion
    warnings: list[str]


def normalize_canonical_document(document: CanonicalDocument) -> ParsedDocument:
    candidates, segmentation_warnings = segment_question_candidates(document)
    assembled = [
        assemble_question_candidate(candidate, ordinal=index)
        for index, candidate in enumerate(candidates, start=1)
    ]

    questions = [item.question for item in assembled]
    warnings = segmentation_warnings + [warning for item in assembled for warning in item.warnings]

    return ParsedDocument(
        metrics=ParseMetrics(
            page_count=len(document.pages),
            question_count=len(questions),
            low_confidence_count=sum(1 for question in questions if question.needs_review),
            warnings=warnings,
            ocr_available=document.extractor.capabilities.supports_ocr,
        ),
        questions=questions,
    )


def segment_question_candidates(
    document: CanonicalDocument,
) -> tuple[list[QuestionCandidate], list[str]]:
    candidates: list[QuestionCandidate] = []
    warnings: list[str] = []
    current_blocks: list[CanonicalBlock] = []
    current_page_number: int | None = None
    current_question_number: str | None = None

    ordered_blocks = sorted(
        (
            block
            for page in document.pages
            for block in page.blocks
            if block.text.strip() and not _is_page_chrome(block)
        ),
        key=lambda block: (block.page_number, block.reading_order),
    )

    for block in ordered_blocks:
        if _is_question_start(block):
            if current_blocks:
                candidates.append(
                    QuestionCandidate(
                        page_number=current_page_number or block.page_number,
                        blocks=list(current_blocks),
                        question_number=current_question_number,
                    )
                )
            current_blocks = [block]
            current_page_number = block.page_number
            current_question_number = _question_number(block.text)
            continue

        if not current_blocks:
            warnings.append(
                f"Page {block.page_number}: ignored block before first question marker: {block.text[:80]}"
            )
            continue

        current_blocks.append(block)

    if current_blocks:
        candidates.append(
            QuestionCandidate(
                page_number=current_page_number or current_blocks[0].page_number,
                blocks=list(current_blocks),
                question_number=current_question_number,
            )
        )

    if not candidates and ordered_blocks:
        warnings.append("No question candidates detected from canonical document")

    return candidates, warnings


def assemble_question_candidate(candidate: QuestionCandidate, *, ordinal: int) -> AssembledQuestion:
    warnings: list[str] = []
    lines = [
        _normalize_block_text(block.text)
        for block in candidate.blocks
        if _normalize_block_text(block.text)
    ]
    chunk = "\n".join(lines)

    question_lines: list[str] = []
    option_lines: list[str] = []
    collecting_options = False

    for index, line in enumerate(lines):
        stripped = line.strip()
        if index == 0:
            match = QUESTION_START_RE.match(stripped)
            stripped = match.group("body").strip() if match else stripped

        if OPTION_RE.match(stripped):
            collecting_options = True
            option_lines.append(stripped)
            continue

        if collecting_options and not _is_metadata_line(stripped):
            option_lines.append(stripped)
            continue

        if not collecting_options and not _is_metadata_line(stripped):
            question_lines.append(stripped)

    options = _assemble_options(option_lines)
    if not options:
        fallback_lines = lines[1:] if len(lines) > 1 else lines
        options = _extract_inline_options(fallback_lines)
        if not options:
            options = _extract_inline_options(lines)

    final_answer_match = FINAL_ANSWER_RE.search(chunk) or INLINE_FINAL_ANSWER_RE.search(chunk)
    explanation_match = EXPLANATION_RE.search(chunk)
    references_match = REFERENCES_RE.search(chunk)
    topic_match = TOPIC_RE.search(chunk)

    final_answer = final_answer_match.group("body").strip() if final_answer_match else None
    if final_answer:
        answer_labels = {
            part.strip().upper() for part in re.split(r"[,/ ]+", final_answer) if part.strip()
        }
        options = [
            option.model_copy(update={"is_correct": option.label in answer_labels})
            for option in options
        ]

    references: list[str] = []
    if references_match:
        references = [
            item.strip(" -") for item in references_match.group("body").splitlines() if item.strip()
        ]

    confidence = 0.4
    if options:
        confidence += 0.2
    if final_answer:
        confidence += 0.2
    if explanation_match:
        confidence += 0.1
    if references:
        confidence += 0.05
    if len(candidate.blocks) > 1:
        confidence += 0.05
    confidence = min(confidence, 0.99)

    if not options:
        label = candidate.question_number or str(ordinal)
        warnings.append(f"Page {candidate.page_number}: question {label} has no options")
        confidence = min(confidence, 0.45)

    question_text = " ".join(line for line in question_lines if line)
    if not question_text:
        label = candidate.question_number or str(ordinal)
        warnings.append(f"Page {candidate.page_number}: question {label} has empty stem")
        confidence = min(confidence, 0.35)

    return AssembledQuestion(
        question=ParsedQuestion(
            source_page=candidate.page_number,
            source_ordinal=ordinal,
            question_text=question_text,
            options=options,
            final_answer=final_answer,
            explanation=explanation_match.group("body").strip() if explanation_match else None,
            references=references,
            parse_confidence=confidence,
            needs_review=confidence < 0.85,
            topic=topic_match.group("body").strip() if topic_match else None,
        ),
        warnings=warnings,
    )


def _assemble_options(lines: list[str]) -> list[ParsedOption]:
    options: list[ParsedOption] = []
    current_label: str | None = None
    current_text_parts: list[str] = []

    for line in lines:
        option_match = OPTION_RE.match(line)
        if option_match:
            if current_label is not None:
                options.append(
                    ParsedOption(
                        label=current_label,
                        text=" ".join(current_text_parts).strip(),
                        display_order=len(options) + 1,
                    )
                )
            current_label = option_match.group("label").upper()
            current_text_parts = [option_match.group("body").strip()]
            continue

        if current_label is not None:
            current_text_parts.append(line.strip())

    if current_label is not None:
        options.append(
            ParsedOption(
                label=current_label,
                text=" ".join(current_text_parts).strip(),
                display_order=len(options) + 1,
            )
        )

    return [option for option in options if option.text]


def _is_question_start(block: CanonicalBlock) -> bool:
    if block.role == "question_label":
        return True
    return QUESTION_START_RE.match(block.text.strip()) is not None


def _question_number(text: str) -> str | None:
    match = QUESTION_START_RE.match(text.strip())
    return match.group("number") if match else None


def _is_metadata_line(line: str) -> bool:
    lowered = line.lower()
    return bool(
        FINAL_ANSWER_RE.match(line)
        or lowered.startswith("explanation")
        or lowered.startswith("references")
        or lowered.startswith("topic")
    )


def _normalize_block_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _is_page_chrome(block: CanonicalBlock) -> bool:
    if block.role in {"header", "footer"}:
        return True
    text = _normalize_block_text(block.text)
    return any(pattern.match(text) for pattern in CHROME_PATTERNS)
