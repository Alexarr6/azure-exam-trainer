from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ConfidenceReason(BaseModel):
    code: str
    message: str
    severity: Literal["info", "warning", "error"] = "info"
    page_number: int | None = None


class ParsedOption(BaseModel):
    label: str
    text: str
    is_correct: bool = False
    display_order: int


class ParsedQuestion(BaseModel):
    source_page: int | None = None
    source_ordinal: int
    question_text: str
    options: list[ParsedOption] = Field(default_factory=list)
    final_answer: str | None = None
    explanation: str | None = None
    references: list[str] = Field(default_factory=list)
    parse_confidence: float = 0.0
    confidence_reasons: list[ConfidenceReason] = Field(default_factory=list)
    needs_review: bool = True
    topic: str | None = None


class ParseMetrics(BaseModel):
    page_count: int
    question_count: int
    low_confidence_count: int
    warnings: list[str] = Field(default_factory=list)
    ocr_available: bool = False


class ParseDecision(BaseModel):
    status: Literal["completed", "needs_review", "failed"]
    overall_confidence: float = 0.0
    reasons: list[ConfidenceReason] = Field(default_factory=list)


class ParsedDocument(BaseModel):
    parser_version: str = "0.1.0"
    metrics: ParseMetrics
    questions: list[ParsedQuestion] = Field(default_factory=list)
    decision: ParseDecision | None = None
    llm_normalization: dict[str, object] | None = None


class LlmNormalizedOption(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str
    text: str


class LlmNormalizedQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_text: str
    options: list[LlmNormalizedOption] = Field(default_factory=list)
    correct_answers: list[str] = Field(default_factory=list)
    explanation: str = ""
    references: list[str] = Field(default_factory=list)
    review_flags: list[
        Literal[
            "noise_removed",
            "answer_inferred_from_block",
            "references_ambiguous",
            "explanation_ambiguous",
            "multiple_questions_suspected",
            "options_incomplete",
            "needs_human_review",
        ]
    ] = Field(default_factory=list)
