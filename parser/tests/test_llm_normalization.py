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

FIXTURES_DIR = Path(__file__).parent / "fixtures" / "llm_normalization"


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


def test_normalize_canonical_document_records_pending_llm_stage_when_candidate_is_salvageable() -> (
    None
):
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

    parsed = normalize_canonical_document(
        document,
        llm_runtime_config=LlmNormalizationRuntimeConfig(enabled=True),
    )

    assert parsed.llm_normalization is not None
    assert parsed.llm_normalization["status"] == "pending"
    assert parsed.llm_normalization["candidates"][0]["reason_code"] == "provider-not-configured"
    assert any(
        reason.code == "llm-normalization-provider-not-configured"
        for reason in parsed.questions[0].confidence_reasons
    )
    assert parsed.questions[0].needs_review is True


def test_normalize_canonical_document_skips_llm_stage_when_candidate_is_clean() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question 7 What should you configure first?"),
                    _block(1, 1, "A. Azure Policy"),
                    _block(1, 2, "B. Resource Group"),
                    _block(1, 3, "Answer: B"),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.llm_normalization is not None
    assert parsed.llm_normalization["status"] == "skipped"
    assert parsed.llm_normalization["candidates"][0]["reason_code"] == "not-needed"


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
