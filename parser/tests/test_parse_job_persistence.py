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
                needs_review=False,
            )
        ],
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
