from typing import Literal, Protocol

from pydantic import BaseModel, Field

from parser_contracts.models import ConfidenceReason, ParseDecision


class ExtractorCapabilities(BaseModel):
    supports_ocr: bool = False
    supports_layout: bool = False
    supports_native_text: bool = True
    supports_remote_processing: bool = False


class ExtractorDescriptor(BaseModel):
    name: str
    version: str
    capabilities: ExtractorCapabilities = Field(default_factory=ExtractorCapabilities)


class CanonicalBoundingBox(BaseModel):
    x: float
    y: float
    width: float
    height: float
    unit: Literal["pt"] = "pt"


class CanonicalTextSpan(BaseModel):
    offset_start: int
    offset_end: int


class CanonicalBlock(BaseModel):
    block_id: str
    page_number: int
    reading_order: int
    text: str
    role: Literal[
        "body",
        "header",
        "footer",
        "question_label",
        "question_stem",
        "option",
        "answer",
        "explanation",
        "reference",
        "unknown",
    ] = "unknown"
    bbox: CanonicalBoundingBox | None = None
    spans: list[CanonicalTextSpan] = Field(default_factory=list)
    source_extractor_name: str
    source_extractor_version: str
    raw_ref: str | None = None


class CanonicalPage(BaseModel):
    page_number: int
    width: float | None = None
    height: float | None = None
    blocks: list[CanonicalBlock] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class CanonicalDocument(BaseModel):
    source_name: str
    extractor: ExtractorDescriptor
    pages: list[CanonicalPage]


class ParseArtifact(BaseModel):
    kind: Literal[
        "extractor_raw",
        "canonical_document",
        "normalized_questions",
        "llm_request",
        "llm_response",
        "llm_failure",
        "debug_bundle",
    ]
    path: str
    mime_type: str
    redaction: Literal["none", "sensitive_source", "user_content"] = "none"
    created_at: str
    description: str | None = None


class ParseWarning(BaseModel):
    code: str
    message: str
    page_number: int | None = None


class ParseJobConfidence(BaseModel):
    overall_confidence: float = 0.0
    completed_questions: int = 0
    needs_review_questions: int = 0
    reasons: list[ConfidenceReason] = Field(default_factory=list)


class LlmNormalizationCandidateState(BaseModel):
    source_ordinal: int
    source_page: int | None = None
    status: Literal["skipped", "pending", "failed", "completed"]
    reason_code: str
    reason: str


class LlmNormalizationStage(BaseModel):
    stage_name: Literal["llm_normalization"] = "llm_normalization"
    stage_version: str
    schema_version: str
    prompt_version: str
    provider: str | None = None
    status: Literal["skipped", "pending", "failed", "completed"]
    candidates: list[LlmNormalizationCandidateState] = Field(default_factory=list)
    artifacts: list[ParseArtifact] = Field(default_factory=list)


class ParseJob(BaseModel):
    job_id: str
    document_sha256: str
    status: Literal[
        "queued",
        "extracting",
        "canonicalized",
        "normalizing",
        "completed",
        "needs_review",
        "failed",
    ]
    extractor: ExtractorDescriptor
    warnings: list[ParseWarning] = Field(default_factory=list)
    artifacts: list[ParseArtifact] = Field(default_factory=list)
    llm_normalization: LlmNormalizationStage | None = None
    confidence: ParseJobConfidence | None = None
    decision: ParseDecision | None = None
    started_at: str
    completed_at: str | None = None


class ExtractResult(BaseModel):
    canonical_document: CanonicalDocument
    artifacts: list[ParseArtifact] = Field(default_factory=list)
    warnings: list[ParseWarning] = Field(default_factory=list)


class ExtractorAdapter(Protocol):
    descriptor: ExtractorDescriptor

    def extract(self, file_path: str, *, job_id: str | None = None) -> ExtractResult: ...


LEGACY_PARSER_BASELINE = {
    "adapter_name": "legacy_pymupdf_text",
    "status": "baseline_only",
    "limitations": [
        "Flattens page layout into page-level text too early.",
        "Depends on regex heuristics as the main parsing strategy.",
        "Does not provide robust multi-page assembly or chrome suppression.",
        "Remains only as a diagnostic and regression baseline for the reboot.",
    ],
}
