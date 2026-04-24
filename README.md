# Azure Exam PDF Trainer

Local-first MVP for ingesting user-provided Azure certification PDFs, extracting normalized questions, reviewing them, and preparing lightweight practice sessions.

## Stack
- Web: Next.js 15, React 19, TypeScript
- Persistence: Prisma + SQLite
- Parser: Python 3.12 with `uv`, Polylith-style workspace, PyMuPDF for embedded-text extraction

## Legal and data guardrails
- This repo stores code and controlled fixtures only.
- Do not commit third-party study PDFs, dumps, or derived datasets.
- Uploads are stored locally under `var/uploads/` and ignored by git.
- Logs should report counts and warnings, not full PDF contents.
- OCR is intentionally out of scope for this pass, except for a clean extension point.

## Project structure
- `app/`: Next.js app router pages and API routes
- `components/`: client components
- `lib/`: Prisma, parser bridge, persistence helpers, contracts
- `prisma/`: schema and migrations
- `parser/`: Python Polylith-style workspace (`bases/`, `components/`, `development/`, `projects/`)
- `var/uploads/`: local upload workspace, gitignored except placeholder

## Quickstart
```bash
cp .env.example .env
pnpm install
uv python install 3.12
make parser-sync
export DATABASE_URL="file:../var/db/app.db"
pnpm db:generate
pnpm db:migrate --name init
make app-dev
```

Open `http://localhost:3000` and upload a local PDF with embedded text.

## Parser CLI from repo root
The parser no longer needs manual `PYTHONPATH` exports or brittle `parser/parser/...` paths.
Run it from the repo root:

```bash
make parser-run PDF=/absolute/or/relative/path/to/file.pdf
make parser-run PDF=var/test-pdfs/foo.pdf EXTRACTOR=azure_document_intelligence
make parser-run-legacy PDF=/tmp/sample.pdf
make parser-run-azure PDF=/tmp/sample.pdf
```

Notes:
- `make parser-run ...` works even if you launched your shell from another user/session, as long as you `cd` into this repo first.
- `uv` is resolved from your `PATH` by default; if needed you can still override it explicitly with `make UV=/path/to/uv parser-sync`.
- The command uses `uv --directory parser run python run_cli.py ...` under the hood, so the parser bootstraps its own workspace import paths instead of requiring manual env setup.
- If `var/test-pdfs/*` is owned by another user on your machine, prefer passing a readable absolute path outside the repo (for example `/tmp/foo.pdf`).

## Verification
```bash
pnpm lint
pnpm typecheck
pnpm test
make parser-test
make parser-lint
uv --directory parser run pre-commit run --all-files
```

## Current MVP slice
- Upload PDF from the browser
- Persist the file locally
- Parse embedded text with PyMuPDF block extraction
- Normalize question text, options, final answer, explanation and references
- Persist documents, questions, options and session metadata in SQLite
- Review parsed output per document
- Build a minimal practice session preview from stored questions

## Notes on parser architecture
The Python side follows the official Polylith workspace shape with `bases/`, `components/`, `development/`, `projects/`, `pyproject.toml`, and `workspace.toml`. The extractor uses PyMuPDF `page.get_text("blocks")` ordered by position, which matches the official docs recommendation when reading order matters more than raw `get_text()` output.
