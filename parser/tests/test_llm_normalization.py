import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from parser_contracts import (
    CanonicalBlock,
    CanonicalDocument,
    CanonicalPage,
    LlmNormalizedQuestion,
)
from parser_extractor import LegacyPyMuPDFTextAdapter
from parser_normalizer import (
    LlmNormalizationRuntimeConfig,
    normalize_canonical_document,
    prompt_template_text,
)
from parser_normalizer.openrouter_provider import (
    OpenRouterLlmNormalizationProvider,
    OpenRouterProviderRequest,
    OpenRouterTransportError,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures" / "llm_normalization"


class StubOpenRouterClient:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def post_json(
        self, *, base_url: str, api_key: str, payload: dict, timeout_seconds: int
    ) -> dict:
        self.calls.append(
            {
                "base_url": base_url,
                "api_key": api_key,
                "payload": payload,
                "timeout_seconds": timeout_seconds,
            }
        )
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


@pytest.mark.parametrize(
    ("fixture_name", "expected_flags"),
    [
        ("noisy_single_question", ["noise_removed"]),
        ("answer_contamination", ["noise_removed", "needs_human_review"]),
        (
            "mixed_question_candidate",
            ["multiple_questions_suspected", "needs_human_review"],
        ),
    ],
)
def test_llm_normalization_fixtures_validate_strict_schema(
    fixture_name: str, expected_flags: list[str]
) -> None:
    fixture = json.loads((FIXTURES_DIR / f"{fixture_name}.json").read_text(encoding="utf-8"))

    normalized = LlmNormalizedQuestion.model_validate(fixture["expected_output"])

    assert normalized.review_flags == expected_flags


def test_llm_normalization_schema_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        LlmNormalizedQuestion.model_validate(
            {
                "question_text": "What should you configure first?",
                "options": [],
                "correct_answers": [],
                "explanation": "",
                "references": [],
                "review_flags": [],
                "unexpected": True,
            }
        )


def test_llm_prompt_template_is_versioned_and_guardrailed() -> None:
    prompt = prompt_template_text()

    assert "Return JSON only" in prompt
    assert "Do not invent content" in prompt
    assert "multiple_questions_suspected" in prompt
    assert "Example 3" in prompt


def test_openrouter_provider_returns_validated_question() -> None:
    client = StubOpenRouterClient(
        [
            {
                "status_code": 200,
                "headers": {"x-request-id": "req-1"},
                "body": {
                    "id": "resp-1",
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "question_text": "Which service stores blobs?",
                                        "options": [
                                            {"label": "A", "text": "Azure Blob Storage"},
                                            {"label": "B", "text": "Azure Files"},
                                        ],
                                        "correct_answers": ["A"],
                                        "explanation": "",
                                        "references": [],
                                        "review_flags": ["noise_removed"],
                                    }
                                )
                            }
                        }
                    ],
                },
            }
        ]
    )
    provider = OpenRouterLlmNormalizationProvider(
        base_url="https://openrouter.ai/api/v1",
        api_key="secret-key",
        client=client,
    )

    result = provider.normalize_candidate(
        OpenRouterProviderRequest(
            model="openai/gpt-4.1-mini",
            prompt="Return JSON only",
            candidate_input="Question 1\nA. Azure Blob Storage\nB. Azure Files\nCorrect Answer: A",
            timeout_seconds=30,
            max_retries=1,
        )
    )

    assert result.normalized_question.correct_answers == ["A"]
    assert result.normalized_question.options[0].label == "A"
    assert client.calls[0]["payload"]["response_format"] == {"type": "json_object"}


def test_openrouter_provider_retries_retryable_transport_failure() -> None:
    client = StubOpenRouterClient(
        [
            OpenRouterTransportError("rate limited", status_code=429, retryable=True),
            {
                "status_code": 200,
                "headers": {},
                "body": {
                    "choices": [
                        {
                            "message": {
                                "content": '{"question_text":"Q","options":[],"correct_answers":[],"explanation":"","references":[],"review_flags":[]}'
                            }
                        }
                    ]
                },
            },
        ]
    )
    provider = OpenRouterLlmNormalizationProvider(
        base_url="https://openrouter.ai/api/v1",
        api_key="secret-key",
        client=client,
    )

    result = provider.normalize_candidate(
        OpenRouterProviderRequest(
            model="openai/gpt-4.1-mini",
            prompt="Return JSON only",
            candidate_input="Question 1",
            timeout_seconds=30,
            max_retries=1,
        )
    )

    assert result.normalized_question.question_text == "Q"
    assert len(client.calls) == 2


def test_normalize_canonical_document_uses_llm_output_and_persists_redacted_artifacts(
    tmp_path: Path,
) -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question 44 A company plans to use Azure Policy. Answer: B"),
                    _block(1, 1, "A. Append"),
                    _block(1, 2, "B. Audit"),
                    _block(1, 3, "C. Deny"),
                    _block(1, 4, "Show Suggested Answer"),
                ],
            )
        ],
    )

    class StubProvider:
        def normalize_candidate(self, provider_request):
            from parser_normalizer.openrouter_provider import (
                OpenRouterProviderArtifacts,
                OpenRouterProviderResult,
            )

            return OpenRouterProviderResult(
                normalized_question=LlmNormalizedQuestion.model_validate(
                    {
                        "question_text": "A company plans to use Azure Policy.",
                        "options": [
                            {"label": "A", "text": "Append"},
                            {"label": "B", "text": "Audit"},
                            {"label": "C", "text": "Deny"},
                        ],
                        "correct_answers": ["B"],
                        "explanation": "",
                        "references": [],
                        "review_flags": ["noise_removed"],
                    }
                ),
                artifacts=OpenRouterProviderArtifacts(
                    request_payload={
                        "Authorization": "Bearer secret-key",
                        "candidate": provider_request.candidate_input,
                    },
                    response_payload={
                        "headers": {"authorization": "Bearer secret-key"},
                        "body": {"token": "secret-key"},
                    },
                ),
            )

    from parser_normalizer import llm_normalization as llm_module

    parsed = None
    original_builder = llm_module._build_provider
    try:
        llm_module._build_provider = lambda config: StubProvider()
        parsed = normalize_canonical_document(
            document,
            llm_runtime_config=LlmNormalizationRuntimeConfig(
                enabled=True,
                provider="openrouter",
                model="openai/gpt-4.1-mini",
                api_key="secret-key",
            ),
            llm_artifact_dir=tmp_path,
        )
    finally:
        llm_module._build_provider = original_builder

    assert parsed is not None
    assert parsed.questions[0].question_text == "A company plans to use Azure Policy."
    assert parsed.questions[0].options[1].is_correct is True
    assert parsed.llm_normalization is not None
    assert parsed.llm_normalization["status"] == "completed"
    request_artifact = Path(parsed.llm_normalization["artifacts"][0]["path"])
    response_artifact = Path(parsed.llm_normalization["artifacts"][1]["path"])
    assert request_artifact.exists()
    assert response_artifact.exists()
    assert "secret-key" not in request_artifact.read_text(encoding="utf-8")
    assert "secret-key" not in response_artifact.read_text(encoding="utf-8")
    assert "[REDACTED]" in request_artifact.read_text(encoding="utf-8")


def test_normalize_canonical_document_marks_candidate_failed_on_invalid_json() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question 44 A company plans to use Azure Policy. Answer: B"),
                    _block(1, 1, "A. Append"),
                    _block(1, 2, "B. Audit"),
                    _block(1, 3, "C. Deny"),
                    _block(1, 4, "Show Suggested Answer"),
                ],
            )
        ],
    )

    from parser_normalizer import llm_normalization as llm_module

    class FailingProvider:
        def normalize_candidate(self, provider_request):
            raise llm_module.OpenRouterInvalidJsonError("OpenRouter response was not valid JSON")

    original_builder = llm_module._build_provider
    try:
        llm_module._build_provider = lambda config: FailingProvider()
        parsed = normalize_canonical_document(
            document,
            llm_runtime_config=LlmNormalizationRuntimeConfig(
                enabled=True,
                provider="openrouter",
                model="openai/gpt-4.1-mini",
                api_key="secret-key",
            ),
        )
    finally:
        llm_module._build_provider = original_builder

    assert parsed.llm_normalization is not None
    assert parsed.llm_normalization["status"] == "failed"
    assert parsed.llm_normalization["candidates"][0]["reason_code"] == "invalid-json"
    assert parsed.questions[0].question_text.startswith("A company plans")
    assert parsed.questions[0].needs_review is True


def _block(page_number: int, reading_order: int, text: str) -> CanonicalBlock:
    descriptor = LegacyPyMuPDFTextAdapter.descriptor
    return CanonicalBlock(
        block_id=f"p{page_number}-b{reading_order}",
        page_number=page_number,
        reading_order=reading_order,
        text=text,
        source_extractor_name=descriptor.name,
        source_extractor_version=descriptor.version,
    )
