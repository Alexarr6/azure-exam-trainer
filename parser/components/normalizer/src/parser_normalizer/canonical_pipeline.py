from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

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
    _clean_option_text,
    _extract_inline_options,
)
from parser_normalizer.llm_normalization import (
    LlmNormalizationRuntimeConfig,
    build_llm_normalization_stage,
    reason_for_candidate_state,
)
from parser_normalizer.scoring import decide_document_status, score_question

QUESTION_START_RE = re.compile(
    r"(?im)^\s*(?:topic\s+\d+\s+)?(?:question\s*#?\s*|q\s*)?(?P<number>\d+)(?:\s+topic\s+\d+)?[\).:-]?\s*(?P<body>.*)$"
)
OPTION_RE = re.compile(r"(?im)^\s*(?P<label>[A-D])[\).:-]\s*(?P<body>.+)$")
CHROME_PATTERNS = [
    re.compile(r"(?i)^https?://www\.examtopics\.com/"),
    re.compile(r"(?i)^community vote distribution"),
    re.compile(r"(?i)^selected answer:?"),
    re.compile(r"(?i)^most voted"),
    re.compile(r"^\d+\/\d+$"),
    re.compile(r"(?i)^\/?\d+\/\d+(?:\/\d+)?(?:,\s*\d{1,2}:\d{2}\s*(?:AM|PM)?)?$"),
    re.compile(r"(?i)^\d{1,2}:\d{2}\s*(?:AM|PM)$"),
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


def normalize_canonical_document(
    document: CanonicalDocument,
    *,
    llm_runtime_config: LlmNormalizationRuntimeConfig | None = None,
    llm_artifact_dir: Path | None = None,
) -> ParsedDocument:
    candidates, segmentation_warnings = segment_question_candidates(document)
    assembled = [
        assemble_question_candidate(candidate, ordinal=index)
        for index, candidate in enumerate(candidates, start=1)
    ]

    questions = [item.question for item in assembled]
    candidate_chunks = [
        "\n".join(block.text for block in candidate.blocks) for candidate in candidates
    ]
    llm_stage, llm_outputs = build_llm_normalization_stage(
        questions=questions,
        candidate_chunks=candidate_chunks,
        runtime_config=llm_runtime_config,
        artifact_dir=llm_artifact_dir,
    )
    questions = [
        _apply_llm_output(question, llm_outputs.get(question.source_ordinal))
        for question in questions
    ]
    llm_reasons_by_ordinal = {
        candidate.source_ordinal: reason_for_candidate_state(candidate)
        for candidate in llm_stage.candidates
        if candidate.status in {"pending", "failed"}
    }
    questions = [
        question.model_copy(
            update={
                "confidence_reasons": question.confidence_reasons
                + (
                    [llm_reasons_by_ordinal[question.source_ordinal]]
                    if question.source_ordinal in llm_reasons_by_ordinal
                    else []
                ),
                "needs_review": question.needs_review
                or question.source_ordinal in llm_reasons_by_ordinal,
            }
        )
        for question in questions
    ]
    warnings = segmentation_warnings + [warning for item in assembled for warning in item.warnings]
    if llm_stage.status == "failed":
        warnings.append(
            "LLM normalization failed for at least one eligible candidate; kept deterministic output"
        )
    elif llm_stage.status == "pending":
        warnings.append(
            "LLM normalization left pending for eligible candidates; deterministic output was persisted"
        )

    return ParsedDocument(
        metrics=ParseMetrics(
            page_count=len(document.pages),
            question_count=len(questions),
            low_confidence_count=sum(1 for question in questions if question.needs_review),
            warnings=warnings,
            ocr_available=document.extractor.capabilities.supports_ocr,
        ),
        questions=questions,
        llm_normalization=llm_stage.model_dump(mode="json"),
        decision=decide_document_status(questions),
    )


def segment_question_candidates(
    document: CanonicalDocument,
) -> tuple[list[QuestionCandidate], list[str]]:
    candidates: list[QuestionCandidate] = []
    warnings: list[str] = []
    current_blocks: list[CanonicalBlock] = []
    current_page_number: int | None = None
    current_question_number: str | None = None

    recurrent_chrome = _detect_recurrent_chrome(document)
    ordered_blocks = sorted(
        (
            block
            for page in document.pages
            for block in page.blocks
            if block.text.strip() and not _is_page_chrome(block, recurrent_chrome)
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
            option.model_copy(
                update={
                    "text": _clean_option_text(
                        option.text, option.label, extra_labels=answer_labels
                    ),
                    "is_correct": option.label in answer_labels,
                }
            )
            for option in options
        ]

    references: list[str] = []
    if references_match:
        references = [
            item.strip(" -") for item in references_match.group("body").splitlines() if item.strip()
        ]

    if not options:
        label = candidate.question_number or str(ordinal)
        warnings.append(f"Page {candidate.page_number}: question {label} has no options")

    question_text = _join_text_parts(question_lines)
    if not question_text:
        label = candidate.question_number or str(ordinal)
        warnings.append(f"Page {candidate.page_number}: question {label} has empty stem")

    explanation = explanation_match.group("body").strip() if explanation_match else None
    confidence, confidence_reasons, needs_review = score_question(
        source_page=candidate.page_number,
        question_text=question_text,
        options=options,
        final_answer=final_answer,
        explanation=explanation,
        references=references,
        spans_multiple_blocks=len(candidate.blocks) > 1,
    )

    return AssembledQuestion(
        question=ParsedQuestion(
            source_page=candidate.page_number,
            source_ordinal=ordinal,
            question_text=question_text,
            options=options,
            final_answer=final_answer,
            explanation=explanation,
            references=references,
            parse_confidence=confidence,
            confidence_reasons=confidence_reasons,
            needs_review=needs_review,
            topic=topic_match.group("body").strip() if topic_match else None,
        ),
        warnings=warnings,
    )


def _apply_llm_output(question: ParsedQuestion, normalized_question) -> ParsedQuestion:
    if normalized_question is None:
        return question

    correct_answers = {answer.strip().upper() for answer in normalized_question.correct_answers}
    options = [
        ParsedOption(
            label=option.label.strip().upper(),
            text=_clean_option_text(
                option.text.strip(), option.label, extra_labels=correct_answers
            ),
            is_correct=option.label.strip().upper() in correct_answers,
            display_order=index,
        )
        for index, option in enumerate(normalized_question.options, start=1)
        if option.text.strip()
    ]
    final_answer = ",".join(sorted(correct_answers)) or None
    explanation = normalized_question.explanation.strip() or None
    references = [
        reference.strip() for reference in normalized_question.references if reference.strip()
    ]
    confidence, confidence_reasons, needs_review = score_question(
        source_page=question.source_page,
        question_text=normalized_question.question_text.strip(),
        options=options,
        final_answer=final_answer,
        explanation=explanation,
        references=references,
        spans_multiple_blocks=False,
    )
    if normalized_question.review_flags:
        confidence_reasons = confidence_reasons + [
            {
                "code": "llm-review-flags-present",
                "message": f"LLM normalization added review flags: {', '.join(normalized_question.review_flags)}",
                "severity": "warning",
                "page_number": question.source_page,
            }
        ]
    return ParsedQuestion(
        source_page=question.source_page,
        source_ordinal=question.source_ordinal,
        question_text=normalized_question.question_text.strip(),
        options=options,
        final_answer=final_answer,
        explanation=explanation,
        references=references,
        parse_confidence=confidence,
        confidence_reasons=confidence_reasons,
        needs_review=needs_review or ("needs_human_review" in normalized_question.review_flags),
        topic=question.topic,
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
                        text=_clean_option_text(
                            _join_text_parts(current_text_parts), current_label
                        ),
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
                text=_clean_option_text(_join_text_parts(current_text_parts), current_label),
                display_order=len(options) + 1,
            )
        )

    return [option for option in options if option.text]


def _is_question_start(block: CanonicalBlock) -> bool:
    if _is_known_chrome_text(block.text):
        return False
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


def _normalize_recurrent_chrome_key(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", _normalize_block_text(text).lower()).strip()


def _detect_recurrent_chrome(document: CanonicalDocument) -> set[str]:
    occurrences: dict[str, set[int]] = {}
    edge_flags: dict[str, list[bool]] = {}

    for page in document.pages:
        total_blocks = len(page.blocks)
        for index, block in enumerate(page.blocks):
            text = _normalize_block_text(block.text)
            key = _normalize_recurrent_chrome_key(text)
            if not key or len(key) > 80:
                continue
            if _is_question_start(block) or OPTION_RE.match(text) or _is_metadata_line(text):
                continue
            if len(text.split()) < 2:
                continue

            occurrences.setdefault(key, set()).add(page.page_number)
            edge_flags.setdefault(key, []).append(
                block.role in {"header", "footer"}
                or index <= 1
                or index >= max(total_blocks - 2, 0)
                or _bbox_near_page_edge(block, page)
            )

    return {
        key
        for key, pages in occurrences.items()
        if len(pages) >= 2 and all(edge_flags.get(key, [False]))
    }


def _bbox_near_page_edge(block: CanonicalBlock, page) -> bool:
    if not block.bbox:
        return False
    if page.height and block.bbox.y + block.bbox.height >= page.height * 0.9:
        return True
    if page.height and block.bbox.y <= page.height * 0.1:
        return True
    return False


def _join_text_parts(parts: list[str]) -> str:
    joined: list[str] = []
    for part in [item.strip() for item in parts if item.strip()]:
        if joined and joined[-1].endswith("-"):
            joined[-1] = f"{joined[-1]}{part}"
            continue
        joined.append(part)
    return " ".join(joined).strip()


def _is_page_chrome(block: CanonicalBlock, recurrent_chrome: set[str]) -> bool:
    text = _normalize_block_text(block.text)
    if block.role in {"header", "footer"} and not _is_question_start(block):
        return True
    return _is_known_chrome_text(text) or (
        _normalize_recurrent_chrome_key(text) in recurrent_chrome
    )


def _is_known_chrome_text(text: str) -> bool:
    normalized = _normalize_block_text(text)
    return any(pattern.match(normalized) for pattern in CHROME_PATTERNS)
