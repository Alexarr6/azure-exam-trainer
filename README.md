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
export PATH="$HOME/.local/bin:$PATH"
uv python install 3.12
uv --directory parser sync --python 3.12
export DATABASE_URL="file:../var/db/app.db"
pnpm db:generate
pnpm db:migrate --name init
pnpm dev
```

Open `http://localhost:3000` and upload a local PDF with embedded text.

## Verification
```bash
pnpm lint
pnpm typecheck
pnpm test
uv --directory parser run pytest
uv --directory parser run ruff check .
uv --directory parser run ruff format --check .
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
