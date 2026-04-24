from __future__ import annotations

import os
from dataclasses import dataclass

from parser_contracts import ExtractorAdapter
from parser_extractor.azure_document_intelligence import AzureDocumentIntelligenceAdapter
from parser_extractor.legacy_adapter import LegacyPyMuPDFTextAdapter

DEFAULT_EXTRACTOR_NAME = "legacy_pymupdf_text"
SUPPORTED_EXTRACTORS = {
    "legacy_pymupdf_text": "Frozen baseline extractor built on local PyMuPDF text blocks",
    "azure_document_intelligence": "Azure Document Intelligence layout-backed extractor",
}


@dataclass(frozen=True, slots=True)
class ExtractorRuntimeConfig:
    active_extractor: str = DEFAULT_EXTRACTOR_NAME
    azure_endpoint: str | None = None
    azure_api_key: str | None = None
    azure_api_version: str = "2024-11-30"
    azure_model_id: str = "prebuilt-layout"
    output_root: str = "var/parser"

    @classmethod
    def from_env(cls) -> "ExtractorRuntimeConfig":
        return cls(
            active_extractor=os.getenv("PARSER_ACTIVE_EXTRACTOR", DEFAULT_EXTRACTOR_NAME),
            azure_endpoint=os.getenv("AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"),
            azure_api_key=os.getenv("AZURE_DOCUMENT_INTELLIGENCE_API_KEY"),
            azure_api_version=os.getenv("AZURE_DOCUMENT_INTELLIGENCE_API_VERSION", "2024-11-30"),
            azure_model_id=os.getenv("AZURE_DOCUMENT_INTELLIGENCE_MODEL_ID", "prebuilt-layout"),
            output_root=os.getenv("PARSER_OUTPUT_ROOT", "var/parser"),
        )


class UnsupportedExtractorError(ValueError):
    pass


class ExtractorConfigurationError(ValueError):
    pass


def resolve_active_extractor_name(requested_name: str | None) -> str:
    candidate = (requested_name or DEFAULT_EXTRACTOR_NAME).strip() or DEFAULT_EXTRACTOR_NAME
    if candidate not in SUPPORTED_EXTRACTORS:
        supported = ", ".join(sorted(SUPPORTED_EXTRACTORS))
        raise UnsupportedExtractorError(
            f"Unsupported extractor '{candidate}'. Supported extractors: {supported}"
        )
    return candidate


def build_extractor(
    config: ExtractorRuntimeConfig | None = None, *, requested_name: str | None = None
) -> ExtractorAdapter:
    runtime_config = config or ExtractorRuntimeConfig.from_env()
    active_name = resolve_active_extractor_name(requested_name or runtime_config.active_extractor)

    if active_name == "legacy_pymupdf_text":
        return LegacyPyMuPDFTextAdapter()

    if not runtime_config.azure_endpoint or not runtime_config.azure_api_key:
        raise ExtractorConfigurationError(
            "azure_document_intelligence requires AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT and "
            "AZURE_DOCUMENT_INTELLIGENCE_API_KEY"
        )

    return AzureDocumentIntelligenceAdapter(
        endpoint=runtime_config.azure_endpoint,
        api_key=runtime_config.azure_api_key,
        api_version=runtime_config.azure_api_version,
        model_id=runtime_config.azure_model_id,
        output_root=runtime_config.output_root,
    )
