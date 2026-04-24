from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[5]
ENV_FILE = REPO_ROOT / ".env"


class ParserSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    parser_output_root: str = Field(default="var/parser", validation_alias="PARSER_OUTPUT_ROOT")
    parser_active_extractor: str = Field(
        default="legacy_pymupdf_text", validation_alias="PARSER_ACTIVE_EXTRACTOR"
    )

    llm_normalization_enabled: bool = Field(
        default=False, validation_alias="PARSER_LLM_NORMALIZATION_ENABLED"
    )
    llm_normalization_provider: str | None = Field(
        default="openrouter", validation_alias="PARSER_LLM_NORMALIZATION_PROVIDER"
    )

    openrouter_api_key: SecretStr | None = Field(
        default=None, validation_alias="OPENROUTER_API_KEY"
    )
    openrouter_model: str = Field(
        default="openai/gpt-4.1-mini", validation_alias="OPENROUTER_MODEL"
    )
    openrouter_base_url: str = Field(
        default="https://openrouter.ai/api/v1", validation_alias="OPENROUTER_BASE_URL"
    )
    openrouter_timeout_seconds: int = Field(
        default=30, validation_alias="OPENROUTER_TIMEOUT_SECONDS"
    )
    openrouter_max_retries: int = Field(default=1, validation_alias="OPENROUTER_MAX_RETRIES")

    azure_document_intelligence_endpoint: str | None = Field(
        default=None, validation_alias="AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"
    )
    azure_document_intelligence_api_key: SecretStr | None = Field(
        default=None, validation_alias="AZURE_DOCUMENT_INTELLIGENCE_API_KEY"
    )
    azure_document_intelligence_api_version: str = Field(
        default="2024-11-30", validation_alias="AZURE_DOCUMENT_INTELLIGENCE_API_VERSION"
    )
    azure_document_intelligence_model_id: str = Field(
        default="prebuilt-layout", validation_alias="AZURE_DOCUMENT_INTELLIGENCE_MODEL_ID"
    )

    @field_validator("llm_normalization_provider")
    @classmethod
    def _normalize_provider(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        return normalized or None

    @field_validator(
        "openrouter_timeout_seconds",
        "openrouter_max_retries",
    )
    @classmethod
    def _validate_non_negative(cls, value: int) -> int:
        if value < 0:
            raise ValueError("must be greater than or equal to 0")
        return value

    @field_validator("openrouter_base_url")
    @classmethod
    def _normalize_openrouter_base_url(cls, value: str) -> str:
        normalized = value.strip().rstrip("/")
        if not normalized:
            raise ValueError("must not be empty")
        return normalized

    def require_openrouter_api_key(self) -> str:
        if not self.openrouter_api_key:
            raise ValueError(
                "OPENROUTER_API_KEY is required when PARSER_LLM_NORMALIZATION_ENABLED=true "
                "and PARSER_LLM_NORMALIZATION_PROVIDER=openrouter"
            )
        return self.openrouter_api_key.get_secret_value()

    def openrouter_api_key_value(self) -> str | None:
        return self.openrouter_api_key.get_secret_value() if self.openrouter_api_key else None

    def azure_document_intelligence_api_key_value(self) -> str | None:
        return (
            self.azure_document_intelligence_api_key.get_secret_value()
            if self.azure_document_intelligence_api_key
            else None
        )

    def redacted_debug_metadata(self) -> dict[str, object]:
        return {
            "parser_output_root": self.parser_output_root,
            "parser_active_extractor": self.parser_active_extractor,
            "llm_normalization_enabled": self.llm_normalization_enabled,
            "llm_normalization_provider": self.llm_normalization_provider,
            "openrouter_model": self.openrouter_model,
            "openrouter_base_url": self.openrouter_base_url,
            "openrouter_timeout_seconds": self.openrouter_timeout_seconds,
            "openrouter_max_retries": self.openrouter_max_retries,
            "azure_document_intelligence_endpoint": self.azure_document_intelligence_endpoint,
            "azure_document_intelligence_api_version": self.azure_document_intelligence_api_version,
            "azure_document_intelligence_model_id": self.azure_document_intelligence_model_id,
            "openrouter_api_key": self._redacted_secret(self.openrouter_api_key),
            "azure_document_intelligence_api_key": self._redacted_secret(
                self.azure_document_intelligence_api_key
            ),
        }

    @staticmethod
    def _redacted_secret(secret: SecretStr | None) -> str | None:
        if not secret:
            return None
        value = secret.get_secret_value()
        if len(value) <= 4:
            return "***"
        return f"***{value[-4:]}"


@lru_cache(maxsize=1)
def get_parser_settings() -> ParserSettings:
    return ParserSettings()
