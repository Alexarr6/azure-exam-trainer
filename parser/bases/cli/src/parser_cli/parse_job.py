from __future__ import annotations

import hashlib
import json
import re
from datetime import UTC, datetime
from pathlib import Path

from parser_contracts import (
    ExtractResult,
    LlmNormalizationStage,
    ParseArtifact,
    ParseJob,
    ParseJobConfidence,
    ParseWarning,
    ParsedDocument,
)
from parser_extractor import build_parse_job


def utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def compute_document_sha256(file_path: str) -> str:
    digest = hashlib.sha256()
    with open(file_path, "rb") as file_handle:
        for chunk in iter(lambda: file_handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_job_id(file_path: str, *, document_sha256: str, started_at: str) -> str:
    stem = Path(file_path).stem or "document"
    safe_stem = re.sub(r"[^a-zA-Z0-9._-]+", "-", stem).strip("-.") or "document"
    started_suffix = started_at.replace(":", "").replace("-", "")
    return f"{safe_stem}-{document_sha256[:12]}-{started_suffix}"


def persist_parse_job(
    *,
    file_path: str,
    output_root: str,
    job_id: str,
    document_sha256: str,
    extract_result: ExtractResult,
    parsed_document: ParsedDocument,
    started_at: str,
    completed_at: str,
) -> tuple[ParseJob, str]:
    artifact_dir = Path(output_root) / job_id
    artifact_dir.mkdir(parents=True, exist_ok=True)

    artifacts = list(extract_result.artifacts)
    artifacts = _ensure_canonical_artifact(
        artifacts=artifacts,
        artifact_dir=artifact_dir,
        canonical_document=extract_result.canonical_document,
    )
    artifacts = _append_llm_artifacts(artifacts=artifacts, parsed_document=parsed_document)
    artifacts, normalized_path = _append_normalized_questions_artifact(
        artifacts=artifacts,
        artifact_dir=artifact_dir,
        parsed_document=parsed_document,
        created_at=completed_at,
    )

    warnings = list(extract_result.warnings) + [
        _normalize_warning(message) for message in parsed_document.metrics.warnings
    ]
    decision = parsed_document.decision
    status = (
        decision.status
        if decision
        else ("needs_review" if parsed_document.metrics.low_confidence_count else "completed")
    )
    parse_job = build_parse_job(
        job_id=job_id,
        document_sha256=document_sha256,
        extractor=extract_result.canonical_document.extractor,
        warnings=warnings,
        artifacts=artifacts,
        status=status,
        started_at=started_at,
        completed_at=completed_at,
    ).model_copy(
        update={
            "llm_normalization": (
                LlmNormalizationStage.model_validate(parsed_document.llm_normalization)
                if parsed_document.llm_normalization
                else None
            ),
            "confidence": ParseJobConfidence(
                overall_confidence=decision.overall_confidence if decision else 0.0,
                completed_questions=(
                    parsed_document.metrics.question_count
                    - parsed_document.metrics.low_confidence_count
                ),
                needs_review_questions=parsed_document.metrics.low_confidence_count,
                reasons=decision.reasons if decision else [],
            ),
            "decision": decision,
        }
    )

    parse_job_path = artifact_dir / "parse_job.json"
    parse_job_path.write_text(parse_job.model_dump_json(indent=2), encoding="utf-8")
    return parse_job, normalized_path


def build_study_payload(parsed_document: ParsedDocument) -> dict[str, object]:
    return {
        "parserVersion": parsed_document.parser_version,
        "metrics": {
            "pageCount": parsed_document.metrics.page_count,
            "questionCount": parsed_document.metrics.question_count,
            "lowConfidenceCount": parsed_document.metrics.low_confidence_count,
            "warnings": parsed_document.metrics.warnings,
            "ocrAvailable": parsed_document.metrics.ocr_available,
        },
        "questions": [
            {
                "sourcePage": question.source_page,
                "sourceOrdinal": question.source_ordinal,
                "questionText": question.question_text,
                "options": [
                    {
                        "label": option.label,
                        "text": option.text,
                        "isCorrect": option.is_correct,
                        "displayOrder": option.display_order,
                    }
                    for option in question.options
                ],
                "finalAnswer": question.final_answer,
                "explanation": question.explanation,
                "references": question.references,
                "parseConfidence": question.parse_confidence,
                "confidenceReasons": [
                    {
                        "code": reason.code,
                        "message": reason.message,
                        "severity": reason.severity,
                        **({"pageNumber": reason.page_number} if reason.page_number else {}),
                    }
                    for reason in question.confidence_reasons
                ],
                "needsReview": question.needs_review,
                "topic": question.topic,
            }
            for question in parsed_document.questions
        ],
    }


def build_cli_payload(parsed_document: ParsedDocument, parse_job: ParseJob) -> dict[str, object]:
    return {
        **build_study_payload(parsed_document),
        "parseJob": {
            "jobId": parse_job.job_id,
            "documentSha256": parse_job.document_sha256,
            "status": parse_job.status,
            "extractor": {
                "name": parse_job.extractor.name,
                "version": parse_job.extractor.version,
                "capabilities": {
                    "supportsOcr": parse_job.extractor.capabilities.supports_ocr,
                    "supportsLayout": parse_job.extractor.capabilities.supports_layout,
                    "supportsNativeText": parse_job.extractor.capabilities.supports_native_text,
                    "supportsRemoteProcessing": (
                        parse_job.extractor.capabilities.supports_remote_processing
                    ),
                },
            },
            "warnings": [
                {
                    "code": warning.code,
                    "message": warning.message,
                    **({"pageNumber": warning.page_number} if warning.page_number else {}),
                }
                for warning in parse_job.warnings
            ],
            "artifacts": [
                {
                    "kind": artifact.kind,
                    "path": artifact.path,
                    "mimeType": artifact.mime_type,
                    "redaction": artifact.redaction,
                    "createdAt": artifact.created_at,
                    **({"description": artifact.description} if artifact.description else {}),
                }
                for artifact in parse_job.artifacts
            ],
            **(
                {"llmNormalization": parse_job.llm_normalization.model_dump(mode="json")}
                if parse_job.llm_normalization
                else {}
            ),
            **(
                {
                    "confidence": {
                        "overallConfidence": parse_job.confidence.overall_confidence,
                        "completedQuestions": parse_job.confidence.completed_questions,
                        "needsReviewQuestions": parse_job.confidence.needs_review_questions,
                        "reasons": [
                            {
                                "code": reason.code,
                                "message": reason.message,
                                "severity": reason.severity,
                                **(
                                    {"pageNumber": reason.page_number} if reason.page_number else {}
                                ),
                            }
                            for reason in parse_job.confidence.reasons
                        ],
                    }
                }
                if parse_job.confidence
                else {}
            ),
            **(
                {
                    "decision": {
                        "status": parse_job.decision.status,
                        "overallConfidence": parse_job.decision.overall_confidence,
                        "reasons": [
                            {
                                "code": reason.code,
                                "message": reason.message,
                                "severity": reason.severity,
                                **(
                                    {"pageNumber": reason.page_number} if reason.page_number else {}
                                ),
                            }
                            for reason in parse_job.decision.reasons
                        ],
                    }
                }
                if parse_job.decision
                else {}
            ),
            "startedAt": parse_job.started_at,
            **({"completedAt": parse_job.completed_at} if parse_job.completed_at else {}),
        },
    }


def _ensure_canonical_artifact(
    *,
    artifacts: list[ParseArtifact],
    artifact_dir: Path,
    canonical_document,
) -> list[ParseArtifact]:
    if any(artifact.kind == "canonical_document" for artifact in artifacts):
        return artifacts

    canonical_path = artifact_dir / "canonical_document.json"
    canonical_path.write_text(canonical_document.model_dump_json(indent=2), encoding="utf-8")
    return artifacts + [
        ParseArtifact(
            kind="canonical_document",
            path=str(canonical_path),
            mime_type="application/json",
            redaction="user_content",
            created_at=utc_now_iso(),
            description="Canonical document persisted from extractor output",
        )
    ]


def _append_llm_artifacts(
    *,
    artifacts: list[ParseArtifact],
    parsed_document: ParsedDocument,
) -> list[ParseArtifact]:
    if not parsed_document.llm_normalization:
        return artifacts
    stage = LlmNormalizationStage.model_validate(parsed_document.llm_normalization)
    known_paths = {artifact.path for artifact in artifacts}
    return artifacts + [
        artifact for artifact in stage.artifacts if artifact.path not in known_paths
    ]


def _append_normalized_questions_artifact(
    *,
    artifacts: list[ParseArtifact],
    artifact_dir: Path,
    parsed_document: ParsedDocument,
    created_at: str,
) -> tuple[list[ParseArtifact], str]:
    normalized_path = artifact_dir / "normalized_questions.json"
    normalized_path.write_text(
        json.dumps(build_normalized_questions_payload(parsed_document), indent=2), encoding="utf-8"
    )
    return artifacts + [
        ParseArtifact(
            kind="normalized_questions",
            path=str(normalized_path),
            mime_type="application/json",
            redaction="user_content",
            created_at=created_at,
            description="Normalized questions and parser metrics",
        )
    ], str(normalized_path)


def build_normalized_questions_payload(parsed_document: ParsedDocument) -> dict[str, object]:
    payload = {
        "parserVersion": parsed_document.parser_version,
        "metrics": parsed_document.model_dump(mode="json")["metrics"],
        "questions": parsed_document.model_dump(mode="json")["questions"],
    }
    if parsed_document.decision:
        payload["decision"] = parsed_document.decision.model_dump(mode="json")
    if parsed_document.llm_normalization:
        payload["llmNormalization"] = parsed_document.llm_normalization
    return payload


def _normalize_warning(message: str) -> ParseWarning:
    page_match = re.match(r"^Page\s+(?P<page>\d+):\s*(?P<body>.+)$", message)
    if page_match:
        return ParseWarning(
            code="normalizer-warning",
            message=page_match.group("body"),
            page_number=int(page_match.group("page")),
        )
    return ParseWarning(code="normalizer-warning", message=message)
