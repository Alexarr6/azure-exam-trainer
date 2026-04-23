- State: DONE
- Current phase: Fase 3 textual MVP hardened for incomplete-question ingestion
- Last update: 2026-04-23 12:44 UTC

## Progress log
- [x] Reviewed repo guidance, approved plan and stack context
- [x] Consulted official Polylith Python workspace docs and PyMuPDF text extraction docs
- [x] Bootstrapped Next.js 15 + TypeScript app skeleton with lint, typecheck, build and Vitest
- [x] Installed `uv` locally and provisioned managed Python 3.12 for the parser workspace
- [x] Added Python Polylith-style parser workspace with PyMuPDF, Pydantic, Ruff, pytest and pre-commit
- [x] Defined Prisma + SQLite schema and applied the initial migration
- [x] Added canonical data contract docs and local data/legal guardrails
- [x] Implemented upload route, parser bridge, persistence layer and review/practice MVP pages
- [x] Ran the verification suite successfully
- [x] Generated a controlled sample PDF and completed a real ingestion smoke test into SQLite
- [x] Hardened parser/upload flow so incomplete questions no longer crash ingestion, added debug dumps and clearer upload failures
- [ ] Optional next: add manual review editing actions and stronger topic/session workflows

## Blockers
- Local parser verification beyond code inspection is currently limited because the checked-in parser virtualenv points at a missing Python 3.12/`uv` runtime.

## Next steps
- Implement explicit manual editing workflow and no-overwrite policy for manually approved questions on reingestion
- Repair the local Python 3.12/`uv` runtime wiring in this workspace so parser-side pytest/ruff can run reproducibly again
