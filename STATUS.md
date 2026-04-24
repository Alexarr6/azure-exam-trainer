- State: DONE
- Current phase: Clean parser execution UX from repo root via Makefile + bootstrap runner
- Last update: 2026-04-24 18:29 UTC

## Progress log
- [x] Added `parser/bootstrap.py` to auto-discover Polylith `*/src` directories and inject them into `sys.path` without manual `PYTHONPATH`
- [x] Added `parser/run_cli.py` as a stable parser entrypoint usable from repo root through `uv --directory parser run python parser/run_cli.py ...`
- [x] Added root `Makefile` with `help`, `parser-preflight`, `parser-sync`, `parser-run`, `parser-run-azure`, `parser-run-legacy`, `parser-test`, `parser-lint`, and `app-dev`
- [x] Made `Makefile` portable: `UV` now resolves from `PATH` by default (still overridable), and parser targets no longer require `pnpm`
- [x] Added bootstrap coverage in `parser/tests/test_bootstrap.py`
- [x] Updated `README.md` with the short operational flow and repo-root parser commands
- [x] Re-verified parser/test/lint flow through the new entrypoints and make targets

## Blockers
- No code blocker remains for this slice
- `var/test-pdfs/az_104.pdf` is still unreadable from this session because of file permissions/ownership outside this change

## Pending approvals
- Ninguna para este pass

## Next steps
- Probar `make parser-run PDF=/ruta/al/pdf.pdf EXTRACTOR=azure_document_intelligence` con un PDF real legible por el usuario
- Si sigue habiendo PDFs root-owned o de otro usuario, normalizar una carpeta de samples legible para evitar falsos fallos de permisos
- Mantener los siguientes passes acotados al pipeline/parser, sin reabrir scope de frontend
