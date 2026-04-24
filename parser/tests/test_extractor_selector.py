from parser_extractor import (
    AzureDocumentIntelligenceAdapter,
    ExtractorConfigurationError,
    ExtractorRuntimeConfig,
    LegacyPyMuPDFTextAdapter,
    UnsupportedExtractorError,
    build_extractor,
    resolve_active_extractor_name,
)


def test_build_extractor_defaults_to_legacy_baseline() -> None:
    extractor = build_extractor(ExtractorRuntimeConfig())

    assert isinstance(extractor, LegacyPyMuPDFTextAdapter)
    assert extractor.descriptor.name == "legacy_pymupdf_text"


def test_build_extractor_requires_credentials_for_azure() -> None:
    config = ExtractorRuntimeConfig(active_extractor="azure_document_intelligence")

    try:
        build_extractor(config)
    except ExtractorConfigurationError as exc:
        assert "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected ExtractorConfigurationError")


def test_build_extractor_constructs_azure_adapter_when_configured() -> None:
    extractor = build_extractor(
        ExtractorRuntimeConfig(
            active_extractor="azure_document_intelligence",
            azure_endpoint="https://example.cognitiveservices.azure.com",
            azure_api_key="test-key",
            output_root="var/test-parser",
        )
    )

    assert isinstance(extractor, AzureDocumentIntelligenceAdapter)
    assert extractor.output_root.as_posix().endswith("var/test-parser")


def test_resolve_active_extractor_name_rejects_unknown_values() -> None:
    try:
        resolve_active_extractor_name("made_up_extractor")
    except UnsupportedExtractorError as exc:
        assert "Supported extractors" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected UnsupportedExtractorError")
