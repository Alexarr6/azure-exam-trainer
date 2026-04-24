# STACK_CONTEXT.md

## Current repo baseline
- Existing repo: `azure-exam-pdf-trainer`
- Current branch line: previous work exists on `iter/001`; this iteration continues on `iter/002`
- Existing stack already in place:
  - Next.js 15 + React 19 + TypeScript
  - Prisma + SQLite
  - Python parser workspace managed with `uv`
  - Current textual parser MVP based on PyMuPDF block extraction
- Strategic document already present: `docs/PARSER_REBOOT_PROPOSAL.md`

## Strategic pivot for this iteration
The repo should pivot from a text-flattening parser architecture to a modular extraction pipeline built around stable contracts.

Target high-level flow:
1. `extractor adapter`
2. `canonical intermediate model`
3. `segmentation / assembly`
4. `normalization`
5. `confidence + review`
6. `export / persistence / UI`
7. `LLM fallback` only for bounded ambiguous cases

## Architectural rules
- Azure Document Intelligence is the **initial extractor adapter**, not the domain model.
- The canonical intermediate model is the main contract boundary.
- Segmentation and normalization must consume canonical structures, not provider-specific JSON.
- The existing textual parser may remain temporarily as a fallback/baseline, but not as the long-term architectural center.
- Future adapters should be possible without rewriting downstream modules (examples: `pymupdf`, `ocr_local`, `docling`).
- Persist raw extractor artifacts for debug/review in gitignored locations.
- Review and confidence are first-class parts of the pipeline, not optional cleanup.

## Likely implementation surfaces
- Python side is the most natural place for extraction adapters and canonical modeling.
- TypeScript/Next.js side can continue handling upload, orchestration, persistence, and review UI.
- A thin bridge between webapp and parser should remain explicit and testable.

## Constraints
- No third-party exam content in git.
- No hard dependency on Azure-specific response shapes outside the adapter layer.
- No LLM-as-parser for whole documents.
- Preserve the current repo and iterate inside it rather than starting over.

## Expected planning outcome
The planner should produce a phased execution plan that:
- reuses the current repo base,
- reshapes the parser architecture into modules,
- introduces Azure DI adapter v1,
- defines contracts and tests before deep implementation,
- leaves room for frontend review work later without frontloading UI changes.
