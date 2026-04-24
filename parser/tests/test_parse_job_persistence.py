import json
from pathlib import Path

from parser_cli.parse_job import build_job_id, persist_parse_job
from parser_contracts import (
    CanonicalBlock,
    CanonicalDocument,
    CanonicalPage,
    ExtractResult,
    ParseArtifact,
    ParseMetrics,
    ParsedDocument,
    ParsedOption,
    ParsedQuestion,
)
from parser_extractor import LegacyPyMuPDFTextAdapter


def test_persist_parse_job_writes_normalized_questions_and_final_envelope(tmp_path: Path) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    started_at = "2026-04-24T13:10:00Z"
    completed_at = "2026-04-24T13:10:03Z"
    document_sha256 = "a" * 64
    job_id = build_job_id(str(input_pdf), document_sha256=document_sha256, started_at=started_at)

    extract_result = ExtractResult(
        canonical_document=CanonicalDocument(
            source_name="sample.pdf",
            extractor=LegacyPyMuPDFTextAdapter.descriptor,
            pages=[
                CanonicalPage(
                    page_number=1,
                    blocks=[
                        CanonicalBlock(
                            block_id="p1-b0",
                            page_number=1,
                            reading_order=0,
                            text="1. Which service stores blobs?",
                            source_extractor_name="legacy_pymupdf_text",
                            source_extractor_version="0.1.0",
                        )
                    ],
                )
            ],
        ),
        artifacts=[
            ParseArtifact(
                kind="extractor_raw",
                path=str(tmp_path / "raw.json"),
                mime_type="application/json",
                redaction="user_content",
                created_at=started_at,
            )
        ],
    )
    Path(extract_result.artifacts[0].path).write_text("{}", encoding="utf-8")

    parsed_document = ParsedDocument(
        metrics=ParseMetrics(
            page_count=1,
            question_count=1,
            low_confidence_count=0,
            warnings=[],
            ocr_available=False,
        ),
        questions=[
            ParsedQuestion(
                source_page=1,
                source_ordinal=1,
                question_text="Which service stores blobs?",
                options=[
                    ParsedOption(
                        label="A", text="Azure Blob Storage", is_correct=True, display_order=1
                    )
                ],
                final_answer="A",
                parse_confidence=0.9,
                confidence_reasons=[],
                needs_review=False,
            )
        ],
        decision={
            "status": "completed",
            "overall_confidence": 0.9,
            "reasons": [
                {
                    "code": "all-questions-complete",
                    "message": "All normalized questions cleared the review threshold",
                    "severity": "info",
                }
            ],
        },
        llm_normalization={
            "stage_name": "llm_normalization",
            "stage_version": "2026-04-24.v1",
            "schema_version": "2026-04-24.v1",
            "prompt_version": "2026-04-24.v1",
            "provider": None,
            "status": "skipped",
            "candidates": [
                {
                    "source_ordinal": 1,
                    "source_page": 1,
                    "status": "skipped",
                    "reason_code": "not-needed",
                    "reason": "Deterministic assembly was already clean enough",
                }
            ],
        },
    )

    parse_job, normalized_path = persist_parse_job(
        file_path=str(input_pdf),
        output_root=str(tmp_path / "parser-output"),
        job_id=job_id,
        document_sha256=document_sha256,
        extract_result=extract_result,
        parsed_document=parsed_document,
        started_at=started_at,
        completed_at=completed_at,
    )

    assert parse_job.status == "completed"
    assert [artifact.kind for artifact in parse_job.artifacts] == [
        "extractor_raw",
        "canonical_document",
        "normalized_questions",
    ]
    assert (
        json.loads(Path(normalized_path).read_text(encoding="utf-8"))["questions"][0][
            "question_text"
        ]
        == "Which service stores blobs?"
    )
    parse_job_path = tmp_path / "parser-output" / job_id / "parse_job.json"
    assert parse_job_path.exists()
    persisted_job = json.loads(parse_job_path.read_text(encoding="utf-8"))
    assert persisted_job["status"] == "completed"
    assert persisted_job["artifacts"][-1]["kind"] == "normalized_questions"
    assert persisted_job["confidence"]["overall_confidence"] == 0.9
    assert persisted_job["decision"]["status"] == "completed"
    assert persisted_job["llm_normalization"]["status"] == "skipped"
    normalized_payload = json.loads(Path(normalized_path).read_text(encoding="utf-8"))
    assert normalized_payload["decision"]["status"] == "completed"
    assert normalized_payload["llmNormalization"]["prompt_version"] == "2026-04-24.v1"


def test_persist_parse_job_uses_explicit_decision_for_needs_review_status(tmp_path: Path) -> None:
    input_pdf = tmp_path / "sample-review.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    started_at = "2026-04-24T13:10:00Z"
    completed_at = "2026-04-24T13:10:03Z"
    job_id = "job-review"

    extract_result = ExtractResult(
        canonical_document=CanonicalDocument(
            source_name="sample-review.pdf",
            extractor=LegacyPyMuPDFTextAdapter.descriptor,
            pages=[CanonicalPage(page_number=1, blocks=[])],
        )
    )
    parsed_document = ParsedDocument(
        metrics=ParseMetrics(
            page_count=1,
            question_count=1,
            low_confidence_count=1,
            warnings=["Page 1: question 1 has no options"],
            ocr_available=False,
        ),
        questions=[
            ParsedQuestion(
                source_page=1,
                source_ordinal=1,
                question_text="Review me",
                options=[],
                parse_confidence=0.35,
                confidence_reasons=[
                    {
                        "code": "options-missing",
                        "message": "No answer options were detected",
                        "severity": "error",
                        "page_number": 1,
                    }
                ],
                needs_review=True,
            )
        ],
        decision={
            "status": "needs_review",
            "overall_confidence": 0.35,
            "reasons": [
                {
                    "code": "review-required",
                    "message": "1 question requires review based on explicit scoring signals",
                    "severity": "warning",
                    "page_number": 1,
                }
            ],
        },
    )

    parse_job, _ = persist_parse_job(
        file_path=str(input_pdf),
        output_root=str(tmp_path / "parser-output"),
        job_id=job_id,
        document_sha256="b" * 64,
        extract_result=extract_result,
        parsed_document=parsed_document,
        started_at=started_at,
        completed_at=completed_at,
    )

    assert parse_job.status == "needs_review"
    assert parse_job.confidence is not None
    assert parse_job.confidence.needs_review_questions == 1
    assert parse_job.decision is not None
    assert parse_job.decision.reasons[0].code == "review-required"


def test_persist_parse_job_includes_llm_artifacts_in_top_level_artifact_index(
    tmp_path: Path,
) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    llm_request_path = tmp_path / "llm.request.redacted.json"
    llm_request_path.write_text('{"Authorization":"[REDACTED]"}', encoding="utf-8")

    extract_result = ExtractResult(
        canonical_document=CanonicalDocument(
            source_name="sample.pdf",
            extractor=LegacyPyMuPDFTextAdapter.descriptor,
            pages=[CanonicalPage(page_number=1, blocks=[])],
        )
    )
    parsed_document = ParsedDocument(
        metrics=ParseMetrics(
            page_count=1,
            question_count=0,
            low_confidence_count=0,
            warnings=[],
            ocr_available=False,
        ),
        questions=[],
        llm_normalization={
            "stage_name": "llm_normalization",
            "stage_version": "2026-04-24.v1",
            "schema_version": "2026-04-24.v1",
            "prompt_version": "2026-04-24.v1",
            "provider": "openrouter",
            "status": "completed",
            "candidates": [],
            "artifacts": [
                {
                    "kind": "llm_request",
                    "path": str(llm_request_path),
                    "mime_type": "application/json",
                    "redaction": "user_content",
                    "created_at": "2026-04-24T13:10:03Z",
                    "description": "Redacted OpenRouter llm_normalization request payload",
                }
            ],
        },
    )

    parse_job, _ = persist_parse_job(
        file_path=str(input_pdf),
        output_root=str(tmp_path / "parser-output"),
        job_id="job-llm-artifacts",
        document_sha256="c" * 64,
        extract_result=extract_result,
        parsed_document=parsed_document,
        started_at="2026-04-24T13:10:00Z",
        completed_at="2026-04-24T13:10:03Z",
    )

    assert any(artifact.kind == "llm_request" for artifact in parse_job.artifacts)
