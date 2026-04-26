# DATA_CONTRACT.md

## Phase 1 status
- The existing `PyMuPDF + flattened text + regex` parser is now a **legacy baseline only**.
- It stays in the repo for diagnostics, regression comparison, and safe fallback during the reboot.
- It is **not** the target architecture for future parsing improvements.
- Practice/review UI stays downstream; parser reboot work is backend-contract first.

## Legacy baseline (frozen)
- Adapter name: `legacy_pymupdf_text`
- Status: `baseline_only`
- Current role:
  - quick local smoke path
  - regression baseline while the modular pipeline is built
  - source of compatibility payloads already consumed by the app
- Known limits:
  - collapses page layout too early into flat text
  - loses geometry and robust reading-order evidence
  - regex heuristics remain the primary parser mechanism
  - weak against multi-page continuity, page chrome, scanned pages, and noisy references

## Modular pipeline contracts

### 1) `ExtractorAdapter`
Responsibility boundary:
- input: source document path
- output: canonical document + extractor artifacts + warnings
- non-goals:
  - no question segmentation
  - no answer inference
  - no normalized-question persistence logic

Minimal contract shape:
```ts
interface ExtractorAdapter {
  readonly descriptor: ExtractorDescriptor;
  extract(input: { filePath: string; documentSha256?: string }): Promise<{
    canonicalDocument: CanonicalDocument;
    artifacts: ParseArtifactMetadata[];
    warnings: ParseWarning[];
  }>;
}
```

Expected first serious implementation in next pass:
- `azure_document_intelligence`

### 2) Canonical intermediate document model
This is the stable handoff between extraction and downstream parsing.

Core entities:
- `CanonicalDocument`
- `CanonicalPage`
- `CanonicalBlock`
- `CanonicalBoundingBox`
- `CanonicalTextSpan`

Required properties:
- extractor provenance (`name`, `version`)
- page order
- reading order per block
- raw text per block
- optional geometry
- optional source raw reference
- warnings per page when extraction is suspicious/incomplete

Rules:
- downstream stages consume the canonical model, not raw Azure JSON and not flattened page text
- a second extractor must be able to target the same canonical model without forcing segmentation changes

### 3) Normalized question model
Current app-facing normalized question contract remains valid and reusable:
- `sourcePage`
- `sourceOrdinal`
- `questionText`
- `options[]`
- `finalAnswer`
- `explanation`
- `references[]`
- `parseConfidence`
- `confidenceReasons[]`
- `needsReview`
- `topic`

Interpretation in the reboot:
- this is a downstream output contract
- the canonical model sits before it
- low-confidence/reviewable questions are still valid output when schema-complete enough for persistence

### 4) Parse job + artifact metadata
A parse job tracks execution state and audit artifacts independently of the normalized questions.

States:
- `queued`
- `extracting`
- `canonicalized`
- `normalizing`
- `completed`
- `needs_review`
- `failed`

Optional runtime stage between candidate assembly and final normalization:
- `llm_normalization`
- current policy: bounded cleaner only, gated per candidate, with OpenRouter as the first real provider behind the existing seam
- runtime config is loaded through a single typed `ParserSettings` layer backed by repo-root `.env`
- parse jobs may record per-candidate stage states:
  - `skipped`: deterministic path was already clean enough or stage disabled
  - `pending`: candidate looked salvageable but no active provider/implementation was available
  - `failed`: a future provider attempt failed validation/runtime checks; deterministic output must still survive
  - `completed`: reserved for future validated LLM cleanups

Artifact kinds:
- `extractor_raw`
- `canonical_document`
- `normalized_questions`
- `llm_request`
- `llm_response`
- `llm_failure`
- `debug_bundle`

Artifact policy:
- local artifacts live under `var/parser/<job-id>/...`
- real user PDFs and sensitive content stay out of git
- artifacts declare a redaction level: `none | sensitive_source | user_content`
- OpenRouter request/response artifacts must be persisted redacted; headers, API keys, bearer tokens and signed URLs are never stored raw
- logs/debug should reference artifact paths, not dump whole sensitive payloads inline

Warning shape:
- `code`
- `message`
- optional `pageNumber`

## Existing app payload compatibility
The current Node upload flow still consumes:
```json
{
  "parserVersion": "0.1.0",
  "metrics": {
    "pageCount": 4,
    "questionCount": 12,
    "lowConfidenceCount": 3,
    "warnings": [],
    "ocrAvailable": false
  },
  "questions": []
}
```

This remains the persistence boundary for now.
The reboot adds an upstream backbone before that payload, rather than replacing the app contract immediately.

## LLM normalization contract (Phase 6 seam)
- integration point: `candidate assembly -> llm_normalization (optional/gated) -> final normalization`
- schema version: `2026-04-24.v1`
- prompt version: `2026-04-24.v1`
- strict output shape (unknown fields rejected):
  - `question_text`
  - `options[]`
  - `correct_answers[]`
  - `explanation`
  - `references[]`
  - `review_flags[]`
- v1 does **not** emit multi-question output; suspected mixed blocks must use `multiple_questions_suspected`
- if the stage is skipped or fails, the deterministic candidate continues through the current normalization path without breaking downstream payload compatibility
- if `PARSER_LLM_NORMALIZATION_ENABLED=true` and provider=`openrouter`, CLI boot must fail fast when `OPENROUTER_API_KEY` is missing

## Idempotency strategy
- Documents are keyed by PDF `sha256`.
- Questions are keyed by `(documentId, fingerprint)` where fingerprint derives from normalized question text plus option texts.
- Reparse persistence is snapshot-based: successful reparses replace all prior questions/options for the document, and parse failures clear stale child rows before marking the document `parse_failed`.
- Duplicate low-value pseudo-questions are skipped only when they match explicit chrome/noise patterns, such as repeated date/time footers like `/19/23, 8:47 AM`; real duplicate stems are preserved with deterministic collision fingerprints.
- Parse jobs and artifacts are keyed separately so multiple parser runs can be audited without duplicating document rows.

## App persistence notes
- `Question.confidenceReasons` persists parser-supplied review diagnostics as JSON alongside `parseConfidence`.
- The interactive review UI can prefer these explicit parser reasons while keeping generic fallback warnings for older rows or parser payloads.

## Still out of scope / guarded for this phase
- production OCR execution as a default path
- unbounded LLM rewriting or multi-question generation
- committing local parser/debug artifacts, PDFs, credentials, provider secrets, or DB reset/cleanup changes
