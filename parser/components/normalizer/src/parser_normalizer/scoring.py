from __future__ import annotations

from parser_contracts import ConfidenceReason, ParseDecision, ParsedOption, ParsedQuestion

QUESTION_REVIEW_THRESHOLD = 0.85


def score_question(
    *,
    source_page: int | None,
    question_text: str,
    options: list[ParsedOption],
    final_answer: str | None,
    explanation: str | None,
    references: list[str],
    spans_multiple_blocks: bool,
) -> tuple[float, list[ConfidenceReason], bool]:
    reasons: list[ConfidenceReason] = []
    score = 0.0

    if question_text.strip():
        score += 0.35
        reasons.append(
            ConfidenceReason(
                code="stem-present",
                message="Question stem was assembled successfully",
                severity="info",
                page_number=source_page,
            )
        )
    else:
        reasons.append(
            ConfidenceReason(
                code="stem-missing",
                message="Question stem is empty after assembly",
                severity="error",
                page_number=source_page,
            )
        )

    if len(options) >= 2:
        score += 0.3
        reasons.append(
            ConfidenceReason(
                code="options-complete",
                message=f"Detected {len(options)} answer options",
                severity="info",
                page_number=source_page,
            )
        )
    elif options:
        score += 0.12
        reasons.append(
            ConfidenceReason(
                code="options-partial",
                message=f"Only {len(options)} option was detected",
                severity="warning",
                page_number=source_page,
            )
        )
    else:
        reasons.append(
            ConfidenceReason(
                code="options-missing",
                message="No answer options were detected",
                severity="error",
                page_number=source_page,
            )
        )

    if final_answer:
        known_labels = {option.label for option in options}
        answer_labels = {
            part.strip().upper()
            for part in final_answer.replace("/", ",").split(",")
            if part.strip()
        }
        if not answer_labels or answer_labels.issubset(known_labels):
            score += 0.2
            reasons.append(
                ConfidenceReason(
                    code="final-answer-aligned",
                    message="Final answer matches detected option labels",
                    severity="info",
                    page_number=source_page,
                )
            )
        else:
            reasons.append(
                ConfidenceReason(
                    code="final-answer-unmapped",
                    message="Final answer references labels not present in detected options",
                    severity="error",
                    page_number=source_page,
                )
            )
    else:
        reasons.append(
            ConfidenceReason(
                code="final-answer-missing",
                message="No explicit final answer was detected",
                severity="warning",
                page_number=source_page,
            )
        )

    if explanation:
        score += 0.08
        reasons.append(
            ConfidenceReason(
                code="explanation-present",
                message="Explanation text was detected",
                severity="info",
                page_number=source_page,
            )
        )

    if references:
        score += 0.04
        reasons.append(
            ConfidenceReason(
                code="references-present",
                message=f"Detected {len(references)} reference line(s)",
                severity="info",
                page_number=source_page,
            )
        )

    if spans_multiple_blocks:
        score += 0.03
        reasons.append(
            ConfidenceReason(
                code="multi-block-evidence",
                message="Question was assembled from multiple canonical blocks",
                severity="info",
                page_number=source_page,
            )
        )

    score = min(round(score, 2), 0.99)
    needs_review = score < QUESTION_REVIEW_THRESHOLD or any(
        reason.severity == "error" for reason in reasons
    )
    return score, reasons, needs_review


def decide_document_status(parsed_questions: list[ParsedQuestion]) -> ParseDecision:
    if not parsed_questions:
        return ParseDecision(
            status="failed",
            overall_confidence=0.0,
            reasons=[
                ConfidenceReason(
                    code="no-questions-normalized",
                    message="No normalized questions were produced from the document",
                    severity="error",
                )
            ],
        )

    reviewable_questions = [question for question in parsed_questions if question.needs_review]
    overall_confidence = round(
        sum(question.parse_confidence for question in parsed_questions) / len(parsed_questions), 2
    )

    reasons = [
        ConfidenceReason(
            code="normalized-question-count",
            message=f"Normalized {len(parsed_questions)} question(s)",
            severity="info",
        )
    ]

    if reviewable_questions:
        reasons.append(
            ConfidenceReason(
                code="review-required",
                message=(
                    f"{len(reviewable_questions)} question(s) require review based on explicit scoring signals"
                ),
                severity="warning",
                page_number=reviewable_questions[0].source_page,
            )
        )
        status = "needs_review"
    else:
        reasons.append(
            ConfidenceReason(
                code="all-questions-complete",
                message="All normalized questions cleared the review threshold",
                severity="info",
            )
        )
        status = "completed"

    return ParseDecision(status=status, overall_confidence=overall_confidence, reasons=reasons)
