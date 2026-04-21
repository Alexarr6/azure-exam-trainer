from pydantic import BaseModel, Field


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
    needs_review: bool = True
    topic: str | None = None


class ParseMetrics(BaseModel):
    page_count: int
    question_count: int
    low_confidence_count: int
    warnings: list[str] = Field(default_factory=list)
    ocr_available: bool = False


class ParsedDocument(BaseModel):
    parser_version: str = "0.1.0"
    metrics: ParseMetrics
    questions: list[ParsedQuestion] = Field(default_factory=list)
