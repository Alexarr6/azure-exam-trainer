from parser_contracts import ExtractorDescriptor, LlmNormalizedQuestion, ParseJob
from parser_extractor import AzureDocumentIntelligenceAdapter, LegacyPyMuPDFTextAdapter


def test_legacy_adapter_descriptor_is_explicitly_baseline_only() -> None:
    descriptor = LegacyPyMuPDFTextAdapter.descriptor

    assert descriptor == ExtractorDescriptor(
        name="legacy_pymupdf_text",
        version="0.1.0",
        capabilities={
            "supports_ocr": False,
            "supports_layout": False,
            "supports_native_text": True,
            "supports_remote_processing": False,
        },
    )


def test_parse_job_accepts_backbone_metadata() -> None:
    job = ParseJob(
        job_id="job-001",
        document_sha256="abc123",
        status="queued",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        warnings=[{"code": "legacy-baseline", "message": "Using frozen legacy extractor"}],
        artifacts=[
            {
                "kind": "canonical_document",
                "path": "var/parser/job-001/canonical.json",
                "mime_type": "application/json",
                "redaction": "user_content",
                "created_at": "2026-04-24T12:15:00Z",
            }
        ],
        started_at="2026-04-24T12:14:00Z",
    )

    assert job.status == "queued"
    assert job.artifacts[0].kind == "canonical_document"


def test_azure_adapter_descriptor_declares_remote_layout_capability() -> None:
    descriptor = AzureDocumentIntelligenceAdapter.descriptor

    assert descriptor == ExtractorDescriptor(
        name="azure_document_intelligence",
        version="0.1.0",
        capabilities={
            "supports_ocr": False,
            "supports_layout": True,
            "supports_native_text": True,
            "supports_remote_processing": True,
        },
    )


def test_llm_normalization_schema_is_strict() -> None:
    normalized = LlmNormalizedQuestion.model_validate(
        {
            "question_text": "Which service stores blobs?",
            "options": [{"label": "A", "text": "Azure Blob Storage"}],
            "correct_answers": ["A"],
            "explanation": "",
            "references": [],
            "review_flags": ["noise_removed"],
        }
    )

    assert normalized.correct_answers == ["A"]

    try:
        LlmNormalizedQuestion.model_validate(
            {
                "question_text": "Which service stores blobs?",
                "options": [],
                "correct_answers": [],
                "explanation": "",
                "references": [],
                "review_flags": [],
                "extra": True,
            }
        )
    except Exception as exc:  # noqa: BLE001
        assert "extra" in str(exc)
    else:  # pragma: no cover - defensive
        raise AssertionError("Expected strict llm normalization schema to reject unknown fields")
