import pytest

from parser_config import ParserSettings


def test_parser_settings_load_expected_defaults() -> None:
    settings = ParserSettings(
        PARSER_OUTPUT_ROOT="var/parser",
        PARSER_ACTIVE_EXTRACTOR="legacy_pymupdf_text",
        _env_file=None,
    )

    assert settings.parser_output_root == "var/parser"
    assert settings.parser_active_extractor == "legacy_pymupdf_text"
    assert settings.llm_normalization_enabled is False
    assert settings.llm_normalization_provider == "openrouter"
    assert settings.openrouter_model == "openai/gpt-4.1-mini"
    assert settings.openrouter_timeout_seconds == 30
    assert settings.openrouter_max_retries == 1
    assert settings.azure_document_intelligence_api_version == "2024-11-30"


@pytest.mark.parametrize(
    ("field_name", "value"),
    [("OPENROUTER_TIMEOUT_SECONDS", -1), ("OPENROUTER_MAX_RETRIES", -1)],
)
def test_parser_settings_reject_invalid_retry_and_timeout_bounds(
    field_name: str, value: int
) -> None:
    with pytest.raises(ValueError):
        ParserSettings(_env_file=None, **{field_name: value})


def test_parser_settings_redacted_debug_metadata_masks_secrets() -> None:
    settings = ParserSettings(
        OPENROUTER_API_KEY="secret-openrouter-token",
        AZURE_DOCUMENT_INTELLIGENCE_API_KEY="secret-azure-token",
        _env_file=None,
    )

    metadata = settings.redacted_debug_metadata()

    assert metadata["openrouter_api_key"] == "***oken"
    assert metadata["azure_document_intelligence_api_key"] == "***oken"
    assert "secret-openrouter-token" not in str(metadata)


def test_parser_settings_can_read_repo_env_example_names(monkeypatch) -> None:
    monkeypatch.setenv("PARSER_LLM_NORMALIZATION_ENABLED", "true")
    monkeypatch.setenv("PARSER_LLM_NORMALIZATION_PROVIDER", "openrouter")
    monkeypatch.setenv("OPENROUTER_API_KEY", "replace-me")
    monkeypatch.setenv("OPENROUTER_MODEL", "openai/gpt-4.1-mini")
    monkeypatch.setenv(
        "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT",
        "https://example.cognitiveservices.azure.com",
    )

    settings = ParserSettings(_env_file=None)

    assert settings.llm_normalization_enabled is True
    assert settings.require_openrouter_api_key() == "replace-me"
    assert (
        settings.azure_document_intelligence_endpoint
        == "https://example.cognitiveservices.azure.com"
    )
