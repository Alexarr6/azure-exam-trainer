import json
from pathlib import Path

import pytest

from parser_extractor import (
    AzureDocumentIntelligenceAdapter,
    AzureDocumentIntelligenceMapper,
    HttpAzureDocumentIntelligenceClient,
)


class StubAzureClient:
    def __init__(self, payload: dict):
        self.payload = payload
        self.calls: list[dict[str, str]] = []

    def analyze_document(self, *, file_path: str, model_id: str, api_version: str) -> dict:
        self.calls.append(
            {
                "file_path": file_path,
                "model_id": model_id,
                "api_version": api_version,
            }
        )
        return self.payload


def load_fixture(name: str = "layout_response.json") -> dict:
    fixture_path = Path(__file__).parent / "fixtures" / "azure_document_intelligence" / name
    return json.loads(fixture_path.read_text(encoding="utf-8"))


class FakeHttpResponse:
    def __init__(
        self, *, payload: dict | None = None, headers: dict[str, str] | None = None
    ) -> None:
        self.payload = payload if payload is not None else {}
        self.headers = headers or {}

    def read(self) -> bytes:
        return json.dumps(self.payload).encode("utf-8")

    def __enter__(self) -> "FakeHttpResponse":
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


def test_mapper_converts_azure_layout_to_canonical_document() -> None:
    payload = load_fixture()
    mapper = AzureDocumentIntelligenceMapper(AzureDocumentIntelligenceAdapter.descriptor)

    mapped = mapper.to_canonical_document(payload, source_name="sample.pdf")

    assert mapped.canonical_document.extractor.name == "azure_document_intelligence"
    assert mapped.canonical_document.pages[0].page_number == 1
    assert [block.text for block in mapped.canonical_document.pages[0].blocks] == [
        "Question 1",
        "You need to choose the right Azure service.",
        "A. Azure Blob Storage",
        "B. Azure Virtual Machines",
    ]
    assert mapped.canonical_document.pages[0].blocks[0].role == "header"
    assert mapped.canonical_document.pages[0].blocks[1].bbox is not None
    assert any(warning.code == "azure-provider-warning" for warning in mapped.warnings)


def test_adapter_persists_raw_and_canonical_artifacts_and_creates_parse_job(tmp_path: Path) -> None:
    payload = load_fixture()
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    client = StubAzureClient(payload)
    adapter = AzureDocumentIntelligenceAdapter(
        client=client,
        output_root=str(tmp_path / "parser-artifacts"),
    )

    result = adapter.extract(str(input_pdf), job_id="job-azure-001")
    parse_job = adapter.create_parse_job(
        job_id="job-azure-001",
        document_sha256="abc123",
        extract_result=result,
        started_at="2026-04-24T12:30:00Z",
        completed_at="2026-04-24T12:30:02Z",
    )

    assert client.calls == [
        {
            "file_path": str(input_pdf),
            "model_id": "prebuilt-layout",
            "api_version": "2024-11-30",
        }
    ]
    assert [artifact.kind for artifact in result.artifacts] == [
        "extractor_raw",
        "canonical_document",
    ]
    for artifact in result.artifacts:
        assert Path(artifact.path).exists()
    raw_payload = json.loads(Path(result.artifacts[0].path).read_text(encoding="utf-8"))
    assert raw_payload["analyzeResult"]["modelId"] == "prebuilt-layout"
    canonical_payload = json.loads(Path(result.artifacts[1].path).read_text(encoding="utf-8"))
    assert canonical_payload["extractor"]["name"] == "azure_document_intelligence"
    assert parse_job.status == "canonicalized"
    assert parse_job.artifacts[0].kind == "extractor_raw"
    assert parse_job.warnings[-1].code == "azure-provider-warning"


def test_http_client_polls_until_succeeded(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    operation_url = "https://example.cognitiveservices.azure.com/operations/123"
    final_payload = load_fixture()
    calls: list[tuple[str, str]] = []
    responses = iter(
        [
            FakeHttpResponse(
                payload={"status": "running"},
                headers={"operation-location": operation_url},
            ),
            FakeHttpResponse(payload={"status": "running"}),
            FakeHttpResponse(payload=final_payload),
        ]
    )

    def fake_urlopen(req, timeout: int):
        calls.append((req.get_method(), req.full_url))
        return next(responses)

    monkeypatch.setattr(
        "parser_extractor.azure_document_intelligence.request.urlopen", fake_urlopen
    )
    monkeypatch.setattr("parser_extractor.azure_document_intelligence.time.sleep", lambda _: None)

    client = HttpAzureDocumentIntelligenceClient(
        endpoint="https://example.cognitiveservices.azure.com",
        api_key="test-key",
        timeout_seconds=5,
        poll_interval_seconds=0,
        max_poll_attempts=3,
    )

    payload = client.analyze_document(
        file_path=str(input_pdf),
        model_id="prebuilt-layout",
        api_version="2024-11-30",
    )

    assert payload["status"] == "succeeded"
    assert payload["analyzeResult"]["modelId"] == "prebuilt-layout"
    assert calls == [
        (
            "POST",
            "https://example.cognitiveservices.azure.com/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30",
        ),
        ("GET", operation_url),
        ("GET", operation_url),
    ]


def test_http_client_raises_on_failed_operation(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    operation_url = "https://example.cognitiveservices.azure.com/operations/failed"
    responses = iter(
        [
            FakeHttpResponse(
                payload={"status": "running"},
                headers={"operation-location": operation_url},
            ),
            FakeHttpResponse(
                payload={
                    "status": "failed",
                    "error": {"code": "InvalidRequest", "message": "Broken PDF"},
                }
            ),
        ]
    )

    def fake_urlopen(req, timeout: int):
        return next(responses)

    monkeypatch.setattr(
        "parser_extractor.azure_document_intelligence.request.urlopen", fake_urlopen
    )
    monkeypatch.setattr("parser_extractor.azure_document_intelligence.time.sleep", lambda _: None)

    client = HttpAzureDocumentIntelligenceClient(
        endpoint="https://example.cognitiveservices.azure.com",
        api_key="test-key",
        timeout_seconds=5,
        poll_interval_seconds=0,
        max_poll_attempts=2,
    )

    with pytest.raises(
        RuntimeError, match=r"Azure DI operation failed \(InvalidRequest: Broken PDF\)"
    ):
        client.analyze_document(
            file_path=str(input_pdf),
            model_id="prebuilt-layout",
            api_version="2024-11-30",
        )


def test_http_client_raises_on_poll_timeout(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    operation_url = "https://example.cognitiveservices.azure.com/operations/slow"
    responses = iter(
        [
            FakeHttpResponse(
                payload={"status": "running"},
                headers={"operation-location": operation_url},
            ),
            FakeHttpResponse(payload={"status": "running"}),
            FakeHttpResponse(payload={"status": "running"}),
        ]
    )

    def fake_urlopen(req, timeout: int):
        return next(responses)

    monkeypatch.setattr(
        "parser_extractor.azure_document_intelligence.request.urlopen", fake_urlopen
    )
    monkeypatch.setattr("parser_extractor.azure_document_intelligence.time.sleep", lambda _: None)

    client = HttpAzureDocumentIntelligenceClient(
        endpoint="https://example.cognitiveservices.azure.com",
        api_key="test-key",
        timeout_seconds=5,
        poll_interval_seconds=0,
        max_poll_attempts=2,
    )

    with pytest.raises(
        RuntimeError, match="Azure DI poll timed out before reaching succeeded status"
    ):
        client.analyze_document(
            file_path=str(input_pdf),
            model_id="prebuilt-layout",
            api_version="2024-11-30",
        )
