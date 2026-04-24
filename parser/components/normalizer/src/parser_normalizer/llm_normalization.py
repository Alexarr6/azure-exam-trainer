from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from parser_config import ParserSettings
from parser_contracts import (
    ConfidenceReason,
    LlmNormalizationCandidateState,
    LlmNormalizationStage,
    LlmNormalizedQuestion,
    ParseArtifact,
    ParsedQuestion,
)
from parser_normalizer.openrouter_provider import (
    OpenRouterInvalidJsonError,
    OpenRouterLlmNormalizationProvider,
    OpenRouterProviderRequest,
    OpenRouterSchemaError,
    OpenRouterTransportError,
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
SECRET_TOKEN_RE = re.compile(r"(?i)(bearer\s+)[a-z0-9._\-]+")
SIGNED_URL_RE = re.compile(r"([?&](?:sig|signature|token|api[-_]?key)=)[^&\s]+", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class LlmNormalizationRuntimeConfig:
    enabled: bool = False
    provider: str | None = None
    model: str = "openai/gpt-4.1-mini"
    base_url: str = "https://openrouter.ai/api/v1"
    timeout_seconds: int = 30
    max_retries: int = 1
    api_key: str | None = None

    @classmethod
    def from_settings(cls, settings: ParserSettings) -> "LlmNormalizationRuntimeConfig":
        return cls(
            enabled=settings.llm_normalization_enabled,
            provider=settings.llm_normalization_provider,
            model=settings.openrouter_model,
            base_url=settings.openrouter_base_url,
            timeout_seconds=settings.openrouter_timeout_seconds,
            max_retries=settings.openrouter_max_retries,
            api_key=settings.openrouter_api_key_value(),
        )


def prompt_template_text() -> str:
    return PROMPT_TEMPLATE_PATH.read_text(encoding="utf-8")


def build_llm_normalization_stage(
    *,
    questions: list[ParsedQuestion],
    candidate_chunks: list[str],
    runtime_config: LlmNormalizationRuntimeConfig | None = None,
    artifact_dir: Path | None = None,
) -> tuple[LlmNormalizationStage, dict[int, LlmNormalizedQuestion]]:
    config = runtime_config or LlmNormalizationRuntimeConfig()
    candidates: list[LlmNormalizationCandidateState] = []
    artifacts: list[ParseArtifact] = []
    normalized_by_ordinal: dict[int, LlmNormalizedQuestion] = {}
    provider = _build_provider(config)
    prompt = prompt_template_text()

    for question, chunk in zip(questions, candidate_chunks, strict=False):
        status, reason_code, reason, normalized_question, candidate_artifacts = _evaluate_candidate(
            question=question,
            chunk=chunk,
            config=config,
            provider=provider,
            prompt=prompt,
            artifact_dir=artifact_dir,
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
        if normalized_question is not None:
            normalized_by_ordinal[question.source_ordinal] = normalized_question
        artifacts.extend(candidate_artifacts)

    overall_status = _stage_status(candidates)
    return (
        LlmNormalizationStage(
            stage_version=LLM_NORMALIZATION_STAGE_VERSION,
            schema_version=LLM_NORMALIZATION_SCHEMA_VERSION,
            prompt_version=LLM_NORMALIZATION_PROMPT_VERSION,
            provider=config.provider,
            status=overall_status,
            candidates=candidates,
            artifacts=artifacts,
        ),
        normalized_by_ordinal,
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
    provider: OpenRouterLlmNormalizationProvider | None,
    prompt: str,
    artifact_dir: Path | None,
) -> tuple[str, str, str, LlmNormalizedQuestion | None, list[ParseArtifact]]:
    eligibility = _eligibility_reason(question=question, chunk=chunk)
    if eligibility is None:
        return "skipped", "not-needed", "Deterministic assembly was already clean enough", None, []

    if not config.enabled:
        return (
            "skipped",
            "disabled",
            "LLM normalization is disabled; deterministic output was kept",
            None,
            [],
        )

    if not config.provider:
        return "failed", "provider-not-configured", eligibility, None, []

    if config.provider != "openrouter":
        return (
            "failed",
            "provider-not-supported",
            f"Unsupported LLM normalization provider: {config.provider}",
            None,
            [],
        )

    if not config.api_key or provider is None:
        return (
            "failed",
            "provider-misconfigured",
            "OpenRouter is enabled but OPENROUTER_API_KEY is missing",
            None,
            [],
        )

    try:
        result = provider.normalize_candidate(
            OpenRouterProviderRequest(
                model=config.model,
                prompt=prompt,
                candidate_input=chunk,
                timeout_seconds=config.timeout_seconds,
                max_retries=config.max_retries,
            )
        )
        return (
            "completed",
            "normalized",
            "Candidate cleaned successfully via OpenRouter",
            result.normalized_question,
            _persist_provider_artifacts(
                question=question,
                artifact_dir=artifact_dir,
                config=config,
                request_payload=result.artifacts.request_payload,
                response_payload=result.artifacts.response_payload,
            ),
        )
    except (OpenRouterTransportError, OpenRouterInvalidJsonError, OpenRouterSchemaError) as exc:
        response_payload = getattr(exc, "response_payload", None)
        return (
            "failed",
            _failure_reason_code(exc),
            str(exc),
            None,
            _persist_provider_artifacts(
                question=question,
                artifact_dir=artifact_dir,
                config=config,
                request_payload={
                    "model": config.model,
                    "prompt_version": LLM_NORMALIZATION_PROMPT_VERSION,
                    "schema_version": LLM_NORMALIZATION_SCHEMA_VERSION,
                    "candidate_input": chunk,
                },
                response_payload=response_payload,
                failure_payload={
                    "error_type": exc.__class__.__name__,
                    "message": str(exc),
                },
            ),
        )


def _build_provider(
    config: LlmNormalizationRuntimeConfig,
) -> OpenRouterLlmNormalizationProvider | None:
    if config.provider != "openrouter" or not config.api_key:
        return None
    return OpenRouterLlmNormalizationProvider(
        base_url=config.base_url,
        api_key=config.api_key,
    )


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


def _failure_reason_code(exc: Exception) -> str:
    if isinstance(exc, OpenRouterInvalidJsonError):
        return "invalid-json"
    if isinstance(exc, OpenRouterSchemaError):
        return "schema-validation-failed"
    if isinstance(exc, OpenRouterTransportError):
        if exc.status_code == 429:
            return "transport-rate-limited"
        return "transport-error"
    return "provider-failed"


def _persist_provider_artifacts(
    *,
    question: ParsedQuestion,
    artifact_dir: Path | None,
    config: LlmNormalizationRuntimeConfig,
    request_payload: dict[str, object] | None,
    response_payload: dict[str, object] | None,
    failure_payload: dict[str, object] | None = None,
) -> list[ParseArtifact]:
    if artifact_dir is None:
        return []

    artifact_dir.mkdir(parents=True, exist_ok=True)
    created_at = _utc_now_iso()
    artifacts: list[ParseArtifact] = []
    ordinal = f"{question.source_ordinal:03d}"

    if request_payload is not None:
        request_path = artifact_dir / f"llm_normalization.candidate_{ordinal}.request.redacted.json"
        request_path.write_text(
            json.dumps(
                _redact_payload(
                    {
                        "job_candidate": {
                            "source_ordinal": question.source_ordinal,
                            "source_page": question.source_page,
                        },
                        "provider": config.provider,
                        "model": config.model,
                        "prompt_version": LLM_NORMALIZATION_PROMPT_VERSION,
                        "schema_version": LLM_NORMALIZATION_SCHEMA_VERSION,
                        "settings": {
                            "timeout_seconds": config.timeout_seconds,
                            "max_retries": config.max_retries,
                            "base_url": config.base_url,
                        },
                        "request": request_payload,
                    },
                    secrets=[secret for secret in [config.api_key] if secret],
                ),
                indent=2,
            ),
            encoding="utf-8",
        )
        artifacts.append(
            ParseArtifact(
                kind="llm_request",
                path=str(request_path),
                mime_type="application/json",
                redaction="user_content",
                created_at=created_at,
                description="Redacted OpenRouter llm_normalization request payload",
            )
        )

    if response_payload is not None:
        response_path = (
            artifact_dir / f"llm_normalization.candidate_{ordinal}.response.redacted.json"
        )
        response_path.write_text(
            json.dumps(
                _redact_payload(
                    response_payload, secrets=[secret for secret in [config.api_key] if secret]
                ),
                indent=2,
            ),
            encoding="utf-8",
        )
        artifacts.append(
            ParseArtifact(
                kind="llm_response",
                path=str(response_path),
                mime_type="application/json",
                redaction="user_content",
                created_at=created_at,
                description="Redacted OpenRouter llm_normalization response payload",
            )
        )

    if failure_payload is not None:
        failure_path = artifact_dir / f"llm_normalization.candidate_{ordinal}.failure.json"
        failure_path.write_text(json.dumps(failure_payload, indent=2), encoding="utf-8")
        artifacts.append(
            ParseArtifact(
                kind="llm_failure",
                path=str(failure_path),
                mime_type="application/json",
                redaction="none",
                created_at=created_at,
                description="LLM normalization provider failure metadata",
            )
        )

    return artifacts


def _redact_payload(payload: object, *, secrets: list[str]) -> object:
    if isinstance(payload, dict):
        redacted: dict[str, object] = {}
        for key, value in payload.items():
            if any(
                token in key.lower() for token in {"authorization", "api_key", "apikey", "token"}
            ):
                redacted[key] = "[REDACTED]"
            else:
                redacted[key] = _redact_payload(value, secrets=secrets)
        return redacted
    if isinstance(payload, list):
        return [_redact_payload(item, secrets=secrets) for item in payload]
    if isinstance(payload, str):
        return _redact_string(payload, secrets=secrets)
    return payload


def _redact_string(value: str, *, secrets: list[str]) -> str:
    redacted = value
    for secret in secrets:
        redacted = redacted.replace(secret, "[REDACTED]")
    redacted = SECRET_TOKEN_RE.sub(r"\1[REDACTED]", redacted)
    redacted = SIGNED_URL_RE.sub(r"\1[REDACTED]", redacted)
    return redacted


def _utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")
