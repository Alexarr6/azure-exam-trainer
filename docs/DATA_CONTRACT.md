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

Artifact kinds:
- `extractor_raw`
- `canonical_document`
- `normalized_questions`
- `debug_bundle`

Artifact policy:
- local artifacts live under `var/parser/<job-id>/...`
- real user PDFs and sensitive content stay out of git
- artifacts declare a redaction level: `none | sensitive_source | user_content`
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

## Idempotency strategy
- Documents are keyed by PDF `sha256`.
- Questions are keyed by `(documentId, fingerprint)` where fingerprint derives from normalized question text plus option texts.
- Parse jobs and artifacts are keyed separately so multiple parser runs can be audited without duplicating document rows.

## Explicit out of scope for Phase 1
- full Azure Document Intelligence integration
- OCR execution
- LLM fallback
- frontend review UX expansion
