from __future__ import annotations

import json
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol
from urllib import error, parse, request

from parser_contracts import (
    CanonicalBlock,
    CanonicalBoundingBox,
    CanonicalDocument,
    CanonicalPage,
    ExtractResult,
    ExtractorCapabilities,
    ExtractorDescriptor,
    ParseArtifact,
    ParseJob,
    ParseWarning,
)


def _utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _artifact_path(output_root: Path, job_id: str, filename: str) -> str:
    return str(output_root / job_id / filename)


def build_parse_job(
    *,
    job_id: str,
    document_sha256: str,
    extractor: ExtractorDescriptor,
    warnings: list[ParseWarning],
    artifacts: list[ParseArtifact],
    status: str = "canonicalized",
    started_at: str | None = None,
    completed_at: str | None = None,
) -> ParseJob:
    return ParseJob(
        job_id=job_id,
        document_sha256=document_sha256,
        status=status,
        extractor=extractor,
        warnings=warnings,
        artifacts=artifacts,
        started_at=started_at or _utc_now_iso(),
        completed_at=completed_at,
    )


class AzureDocumentIntelligenceClient(Protocol):
    def analyze_document(
        self, *, file_path: str, model_id: str, api_version: str
    ) -> dict[str, Any]: ...


class HttpAzureDocumentIntelligenceClient:
    def __init__(
        self,
        *,
        endpoint: str,
        api_key: str,
        timeout_seconds: int = 60,
        poll_interval_seconds: float = 1.0,
        max_poll_attempts: int = 60,
    ) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds
        self.poll_interval_seconds = poll_interval_seconds
        self.max_poll_attempts = max_poll_attempts

    def analyze_document(
        self, *, file_path: str, model_id: str, api_version: str
    ) -> dict[str, Any]:
        analyze_url = (
            f"{self.endpoint}/documentintelligence/documentModels/"
            f"{parse.quote(model_id, safe='')}:analyze?api-version={parse.quote(api_version, safe='')}"
        )
        with open(file_path, "rb") as pdf_file:
            payload = pdf_file.read()

        req = request.Request(
            analyze_url,
            data=payload,
            method="POST",
            headers={
                "Content-Type": "application/pdf",
                "Ocp-Apim-Subscription-Key": self.api_key,
            },
        )
        try:
            with request.urlopen(req, timeout=self.timeout_seconds) as response:
                operation_location = response.headers.get(
                    "operation-location"
                ) or response.headers.get("Operation-Location")
                initial_payload = self._load_json_response(response)
        except error.HTTPError as exc:  # pragma: no cover - exercised indirectly via adapter errors
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Azure DI analyze request failed: {exc.code} {detail}") from exc

        if not operation_location:
            raise RuntimeError("Azure DI analyze request did not return operation-location header")

        initial_status = self._normalize_status(initial_payload)
        if initial_status == "succeeded":
            return initial_payload
        if initial_status == "failed":
            raise RuntimeError(self._format_failed_operation_message(initial_payload))
        if initial_status not in {None, "notstarted", "running"}:
            raise RuntimeError(
                f"Azure DI analyze request returned unexpected initial status: {initial_status}"
            )

        last_payload = initial_payload or {
            "status": "running",
            "operationLocation": operation_location,
        }
        for attempt in range(1, self.max_poll_attempts + 1):
            if attempt > 1:
                time.sleep(self.poll_interval_seconds)
            last_payload = self._poll_operation(operation_location)
            status = self._normalize_status(last_payload)
            if status == "succeeded":
                return last_payload
            if status == "failed":
                raise RuntimeError(self._format_failed_operation_message(last_payload))
            if status not in {None, "notstarted", "running"}:
                raise RuntimeError(f"Azure DI poll returned unexpected status: {status}")

        raise RuntimeError(
            "Azure DI poll timed out before reaching succeeded status "
            f"after {self.max_poll_attempts} attempts; last_status={self._normalize_status(last_payload) or 'unknown'}"
        )

    def _poll_operation(self, operation_location: str) -> dict[str, Any]:
        poll_req = request.Request(
            operation_location,
            method="GET",
            headers={"Ocp-Apim-Subscription-Key": self.api_key},
        )
        try:
            with request.urlopen(poll_req, timeout=self.timeout_seconds) as response:
                return self._load_json_response(response)
        except error.HTTPError as exc:  # pragma: no cover - exercised indirectly via adapter errors
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Azure DI poll request failed: {exc.code} {detail}") from exc

    @staticmethod
    def _load_json_response(response: Any) -> dict[str, Any]:
        raw_body = response.read().decode("utf-8").strip()
        if not raw_body:
            return {}
        payload = json.loads(raw_body)
        if not isinstance(payload, dict):
            raise RuntimeError("Azure DI response payload must be a JSON object")
        return payload

    @staticmethod
    def _normalize_status(payload: dict[str, Any]) -> str | None:
        status = payload.get("status")
        if status is None:
            return None
        return str(status).strip().lower()

    @staticmethod
    def _format_failed_operation_message(payload: dict[str, Any]) -> str:
        error_payload = payload.get("error") or {}
        code = error_payload.get("code")
        message = error_payload.get("message")
        detail = ": ".join(str(part) for part in [code, message] if part)
        suffix = f" ({detail})" if detail else ""
        return f"Azure DI operation failed{suffix}"


@dataclass(slots=True)
class AzureCanonicalizationResult:
    canonical_document: CanonicalDocument
    warnings: list[ParseWarning]


class AzureDocumentIntelligenceMapper:
    def __init__(self, descriptor: ExtractorDescriptor) -> None:
        self.descriptor = descriptor

    def to_canonical_document(
        self, raw_payload: dict[str, Any], *, source_name: str
    ) -> AzureCanonicalizationResult:
        analyze_result = raw_payload.get("analyzeResult") or {}
        page_lookup = {
            page.get("pageNumber"): page
            for page in analyze_result.get("pages", [])
            if page.get("pageNumber")
        }

        blocks_by_page: dict[int, list[CanonicalBlock]] = {}
        warnings: list[ParseWarning] = []

        for paragraph_index, paragraph in enumerate(analyze_result.get("paragraphs", [])):
            page_number = self._paragraph_page_number(paragraph)
            if page_number is None:
                warnings.append(
                    ParseWarning(
                        code="azure-paragraph-missing-page",
                        message=f"Paragraph {paragraph_index} has no bounding region page number",
                    )
                )
                continue

            text = str(paragraph.get("content") or "").strip()
            if not text:
                warnings.append(
                    ParseWarning(
                        code="azure-empty-paragraph",
                        message=f"Paragraph {paragraph_index} on page {page_number} has no text",
                        page_number=page_number,
                    )
                )
                continue

            role = self._map_role(paragraph.get("role"))
            polygon = self._first_polygon(paragraph)
            spans = paragraph.get("spans") or []
            blocks_by_page.setdefault(page_number, []).append(
                CanonicalBlock(
                    block_id=f"p{page_number}-b{len(blocks_by_page.get(page_number, []))}",
                    page_number=page_number,
                    reading_order=len(blocks_by_page.get(page_number, [])),
                    text=text,
                    role=role,
                    bbox=self._polygon_to_bbox(polygon),
                    spans=[
                        {
                            "offset_start": int(span.get("offset", 0)),
                            "offset_end": int(span.get("offset", 0)) + int(span.get("length", 0)),
                        }
                        for span in spans
                    ],
                    source_extractor_name=self.descriptor.name,
                    source_extractor_version=self.descriptor.version,
                    raw_ref=f"analyzeResult.paragraphs[{paragraph_index}]",
                )
            )

        pages: list[CanonicalPage] = []
        for page_number in sorted(page_lookup):
            page = page_lookup[page_number]
            page_warnings = [
                warning.message for warning in warnings if warning.page_number == page_number
            ]
            pages.append(
                CanonicalPage(
                    page_number=page_number,
                    width=float(page.get("width")) if page.get("width") is not None else None,
                    height=float(page.get("height")) if page.get("height") is not None else None,
                    blocks=blocks_by_page.get(page_number, []),
                    warnings=page_warnings,
                )
            )

        if not pages and analyze_result.get("pages"):
            warnings.append(
                ParseWarning(
                    code="azure-no-canonical-blocks",
                    message="Azure DI returned pages but no canonical blocks could be mapped",
                )
            )

        for provider_warning in raw_payload.get("warnings", []):
            warnings.append(
                ParseWarning(
                    code="azure-provider-warning",
                    message=str(provider_warning.get("message") or "Azure provider warning"),
                    page_number=provider_warning.get("pageNumber"),
                )
            )

        return AzureCanonicalizationResult(
            canonical_document=CanonicalDocument(
                source_name=source_name,
                extractor=self.descriptor,
                pages=pages,
            ),
            warnings=warnings,
        )

    @staticmethod
    def _paragraph_page_number(paragraph: dict[str, Any]) -> int | None:
        regions = paragraph.get("boundingRegions") or []
        if not regions:
            return None
        page_number = regions[0].get("pageNumber")
        return int(page_number) if page_number is not None else None

    @staticmethod
    def _first_polygon(paragraph: dict[str, Any]) -> list[float] | None:
        regions = paragraph.get("boundingRegions") or []
        if not regions:
            return None
        polygon = regions[0].get("polygon")
        return [float(value) for value in polygon] if polygon else None

    @staticmethod
    def _polygon_to_bbox(polygon: list[float] | None) -> CanonicalBoundingBox | None:
        if not polygon or len(polygon) < 8:
            return None
        xs = polygon[0::2]
        ys = polygon[1::2]
        return CanonicalBoundingBox(
            x=min(xs),
            y=min(ys),
            width=max(xs) - min(xs),
            height=max(ys) - min(ys),
        )

    @staticmethod
    def _map_role(raw_role: str | None) -> str:
        return {
            "title": "header",
            "pageHeader": "header",
            "pageFooter": "footer",
            "sectionHeading": "header",
            "footnote": "reference",
            "formulaBlock": "body",
        }.get(str(raw_role or ""), "body")


class AzureDocumentIntelligenceAdapter:
    descriptor = ExtractorDescriptor(
        name="azure_document_intelligence",
        version="0.1.0",
        capabilities=ExtractorCapabilities(
            supports_ocr=False,
            supports_layout=True,
            supports_native_text=True,
            supports_remote_processing=True,
        ),
    )

    def __init__(
        self,
        *,
        endpoint: str | None = None,
        api_key: str | None = None,
        api_version: str = "2024-11-30",
        model_id: str = "prebuilt-layout",
        output_root: str = "var/parser",
        client: AzureDocumentIntelligenceClient | None = None,
    ) -> None:
        self.endpoint = endpoint
        self.api_key = api_key
        self.api_version = api_version
        self.model_id = model_id
        self.output_root = Path(output_root)
        self.client = client or self._build_default_client()
        self.mapper = AzureDocumentIntelligenceMapper(self.descriptor)

    def extract(self, file_path: str, *, job_id: str | None = None) -> ExtractResult:
        source_path = Path(file_path)
        resolved_job_id = job_id or source_path.stem
        raw_payload = self.client.analyze_document(
            file_path=file_path,
            model_id=self.model_id,
            api_version=self.api_version,
        )
        canonicalized = self.mapper.to_canonical_document(raw_payload, source_name=source_path.name)
        artifact_dir = self.output_root / resolved_job_id
        artifact_dir.mkdir(parents=True, exist_ok=True)

        raw_artifact_path = artifact_dir / "azure_document_intelligence.raw.json"
        raw_artifact_path.write_text(json.dumps(raw_payload, indent=2), encoding="utf-8")

        canonical_artifact_path = artifact_dir / "canonical_document.json"
        canonical_artifact_path.write_text(
            canonicalized.canonical_document.model_dump_json(indent=2), encoding="utf-8"
        )

        created_at = _utc_now_iso()
        artifacts = [
            ParseArtifact(
                kind="extractor_raw",
                path=str(raw_artifact_path),
                mime_type="application/json",
                redaction="user_content",
                created_at=created_at,
                description="Raw Azure Document Intelligence analyze result",
            ),
            ParseArtifact(
                kind="canonical_document",
                path=str(canonical_artifact_path),
                mime_type="application/json",
                redaction="user_content",
                created_at=created_at,
                description="Canonical document mapped from Azure Document Intelligence",
            ),
        ]

        return ExtractResult(
            canonical_document=canonicalized.canonical_document,
            artifacts=artifacts,
            warnings=canonicalized.warnings,
        )

    def create_parse_job(
        self,
        *,
        job_id: str,
        document_sha256: str,
        extract_result: ExtractResult,
        started_at: str | None = None,
        completed_at: str | None = None,
    ) -> ParseJob:
        return build_parse_job(
            job_id=job_id,
            document_sha256=document_sha256,
            extractor=self.descriptor,
            warnings=extract_result.warnings,
            artifacts=extract_result.artifacts,
            status="canonicalized",
            started_at=started_at,
            completed_at=completed_at,
        )

    def _build_default_client(self) -> AzureDocumentIntelligenceClient:
        if not self.endpoint or not self.api_key:
            raise ValueError(
                "AzureDocumentIntelligenceAdapter requires endpoint and api_key when no client is injected"
            )
        return HttpAzureDocumentIntelligenceClient(endpoint=self.endpoint, api_key=self.api_key)
