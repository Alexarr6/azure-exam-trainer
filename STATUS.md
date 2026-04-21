- State: DONE
- Current phase: Fase 1 complete, Fase 2 complete, Fase 3 textual MVP complete
- Last update: 2026-04-21 17:34 UTC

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
- [ ] Optional next: add manual review editing actions and stronger topic/session workflows

## Blockers
- None

## Next steps
- Implement explicit manual editing workflow and no-overwrite policy for manually approved questions on reingestion