from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

from parser_contracts import (
    ConfidenceReason,
    LlmNormalizationCandidateState,
    LlmNormalizationStage,
    ParsedQuestion,
)

LLM_NORMALIZATION_STAGE_VERSION = "2026-04-24.v1"
LLM_NORMALIZATION_SCHEMA_VERSION = "2026-04-24.v1"
LLM_NORMALIZATION_PROMPT_VERSION = "2026-04-24.v1"
PROMPT_TEMPLATE_PATH = (
    Path(__file__).resolve().parents[4] / "prompts" / "llm_normalization" / "2026-04-24.v1.txt"
)
CHROME_SIGNAL_RE = re.compile(
    r"(?i)(most voted|show suggested answer|discussion\s+\d+\s+comments|community vote distribution)"
)
METADATA_LEAK_RE = re.compile(r"(?i)(answer|correct answer|explanation|reference)s?\s*[:\-]")
QUESTION_MARKER_RE = re.compile(r"(?im)\bquestion\s+\d+\b|^\s*\d+[\).:-]", re.MULTILINE)


@dataclass(frozen=True, slots=True)
class LlmNormalizationRuntimeConfig:
    enabled: bool = False
    provider: str | None = None

    @classmethod
    def from_env(cls) -> "LlmNormalizationRuntimeConfig":
        enabled = os.getenv("PARSER_LLM_NORMALIZATION_ENABLED", "false").lower() in {
            "1",
            "true",
            "yes",
            "on",
        }
        provider = os.getenv("PARSER_LLM_NORMALIZATION_PROVIDER")
        return cls(enabled=enabled, provider=provider.strip() if provider else None)


def prompt_template_text() -> str:
    return PROMPT_TEMPLATE_PATH.read_text(encoding="utf-8")


def build_llm_normalization_stage(
    *,
    questions: list[ParsedQuestion],
    candidate_chunks: list[str],
    runtime_config: LlmNormalizationRuntimeConfig | None = None,
) -> LlmNormalizationStage:
    config = runtime_config or LlmNormalizationRuntimeConfig()
    candidates: list[LlmNormalizationCandidateState] = []

    for question, chunk in zip(questions, candidate_chunks, strict=False):
        status, reason_code, reason = _evaluate_candidate(
            question=question, chunk=chunk, config=config
        )
        candidates.append(
            LlmNormalizationCandidateState(
                source_ordinal=question.source_ordinal,
                source_page=question.source_page,
                status=status,
                reason_code=reason_code,
                reason=reason,
            )
        )

    overall_status = _stage_status(candidates)
    return LlmNormalizationStage(
        stage_version=LLM_NORMALIZATION_STAGE_VERSION,
        schema_version=LLM_NORMALIZATION_SCHEMA_VERSION,
        prompt_version=LLM_NORMALIZATION_PROMPT_VERSION,
        provider=config.provider,
        status=overall_status,
        candidates=candidates,
    )


def reason_for_candidate_state(candidate: LlmNormalizationCandidateState) -> ConfidenceReason:
    severity = "warning" if candidate.status in {"pending", "failed"} else "info"
    return ConfidenceReason(
        code=f"llm-normalization-{candidate.reason_code}",
        message=candidate.reason,
        severity=severity,
        page_number=candidate.source_page,
    )


def _evaluate_candidate(
    *,
    question: ParsedQuestion,
    chunk: str,
    config: LlmNormalizationRuntimeConfig,
) -> tuple[str, str, str]:
    eligibility = _eligibility_reason(question=question, chunk=chunk)
    if eligibility is None:
        return "skipped", "not-needed", "Deterministic assembly was already clean enough"

    if not config.enabled:
        return "skipped", "disabled", "LLM normalization is disabled; deterministic output was kept"

    if not config.provider:
        return "pending", "provider-not-configured", eligibility

    return "pending", "provider-not-implemented", eligibility


def _eligibility_reason(*, question: ParsedQuestion, chunk: str) -> str | None:
    markers = len(QUESTION_MARKER_RE.findall(chunk))
    if markers > 1:
        return "Candidate appears to contain multiple questions and should be reviewed before persistence"
    if METADATA_LEAK_RE.search(question.question_text):
        return "Question stem still contains answer/explanation/reference contamination"
    if any(METADATA_LEAK_RE.search(option.text) for option in question.options):
        return "Option text still contains answer/explanation/reference contamination"
    if CHROME_SIGNAL_RE.search(chunk):
        return "Residual site chrome/noise survived deterministic cleanup"
    if question.needs_review and question.options:
        return "Candidate is reviewable but still salvageable by bounded LLM normalization"
    return None


def _stage_status(candidates: list[LlmNormalizationCandidateState]) -> str:
    if any(candidate.status == "failed" for candidate in candidates):
        return "failed"
    if any(candidate.status == "pending" for candidate in candidates):
        return "pending"
    if any(candidate.status == "completed" for candidate in candidates):
        return "completed"
    return "skipped"
