# DATA_CONTRACT.md

## Canonical normalized question

```json
{
  "sourcePage": 4,
  "sourceOrdinal": 12,
  "questionText": "Which Azure service stores unstructured object data?",
  "options": [
    { "label": "A", "text": "Blob Storage", "isCorrect": true, "displayOrder": 1 }
  ],
  "finalAnswer": "A",
  "explanation": "Blob Storage stores unstructured object data.",
  "references": ["https://learn.microsoft.com/..."],
  "parseConfidence": 0.9,
  "needsReview": false,
  "topic": "Storage"
}
```

## Pipeline states
- `uploaded`
- `parsed`
- `needs_review`
- `approved`
- `practice_ready`
- `parse_failed`

## Idempotency strategy
- Documents are keyed by PDF `sha256`.
- Questions are keyed by `(documentId, fingerprint)` where the fingerprint is derived from normalized question text plus option texts.
- Re-ingesting the same PDF updates parser metadata and upserts question rows instead of duplicating them.
- Manually edited questions are modeled explicitly in the schema (`manuallyEdited`) for later no-overwrite policies.

## OCR extension point
- The parser currently uses embedded text extraction via PyMuPDF.
- `ocrAvailable=false` is reported in parser metrics.
- A later OCR adapter can plug into the extractor layer without changing the normalized contract.
