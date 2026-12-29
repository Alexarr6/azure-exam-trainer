from __future__ import annotations

from pathlib import Path

from parser_contracts import (
    CanonicalDocument,
    ParseMetrics,
    ParsedDocument,
    ParsedOption,
    ParsedQuestion,
)
from parser_normalizer.assembly import assemble_question_candidate
from parser_normalizer.questions import _clean_option_text
from parser_normalizer.segmentation import QuestionCandidate, segment_question_candidates
from parser_normalizer.llm_normalization import (
    LlmNormalizationRuntimeConfig,
    build_llm_normalization_stage,
    reason_for_candidate_state,
)
from parser_normalizer.scoring import decide_document_status, score_question


def normalize_canonical_document(
    document: CanonicalDocument,
    *,
    llm_runtime_config: LlmNormalizationRuntimeConfig | None = None,
    llm_artifact_dir: Path | None = None,
) -> ParsedDocument:
    return normalize_with_sources(
        document, llm_runtime_config=llm_runtime_config, llm_artifact_dir=llm_artifact_dir
    )[0]


def normalize_with_sources(
    document: CanonicalDocument,
    *,
    llm_runtime_config: LlmNormalizationRuntimeConfig | None = None,
    llm_artifact_dir: Path | None = None,
) -> tuple[ParsedDocument, list[QuestionCandidate]]:
    """Retain the source spans paired with non-empty normalized questions."""
    candidates, segmentation_warnings = segment_question_candidates(document)
    assembled = []
    usable_candidates = []
    for candidate in candidates:
        item = assemble_question_candidate(candidate, ordinal=len(assembled) + 1)
        if not item.question.question_text:
            segmentation_warnings.append(f"Page {candidate.page_number}: skipped empty stem")
            continue
        assembled.append(item)
        usable_candidates.append(candidate)

    questions = [item.question for item in assembled]
    candidate_chunks = [
        "\n".join(block.text for block in candidate.blocks) for candidate in usable_candidates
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

    result = ParsedDocument(
        parser_version="0.4.0",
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
    return result, usable_candidates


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
