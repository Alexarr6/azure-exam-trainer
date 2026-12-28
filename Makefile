SHELL := /bin/sh
.DEFAULT_GOAL := help

UV ?= uv
PNPM ?= pnpm
PYTHON ?= python
PARSER_RUNNER := run_cli.py
PARSER_EXTRACTOR ?= local_layout
EXTRACTOR ?= $(PARSER_EXTRACTOR)
PDF ?=

.PHONY: help parser-preflight parser-sync parser-run parser-run-azure parser-run-legacy parser-test parser-lint app-dev app-preflight

help:
	@printf '%s\n' \
	  'Available targets:' \
	  '  make parser-preflight              # verify uv and parser workspace basics' \
	  '  make parser-sync                   # sync parser virtualenv with uv' \
	  '  make parser-run PDF=... [EXTRACTOR=local_layout|legacy_pymupdf_text|azure_document_intelligence]' \
	  '  make parser-run-azure PDF=...      # shortcut for Azure DI extractor' \
	  '  make parser-run-legacy PDF=...     # shortcut for legacy PyMuPDF extractor' \
	  '  make parser-test                   # parser pytest suite' \
	  '  make parser-lint                   # parser ruff checks + format check' \
	  '  make app-dev                       # Next.js dev server'

parser-preflight:
	@command -v "$(UV)" >/dev/null 2>&1 || { echo "uv not found in PATH (or set UV=/path/to/uv)" >&2; exit 1; }
	@test -f parser/pyproject.toml || { echo 'parser/pyproject.toml missing' >&2; exit 1; }
	@test -f parser/$(PARSER_RUNNER) || { echo 'parser/$(PARSER_RUNNER) missing' >&2; exit 1; }

parser-sync: parser-preflight
	$(UV) --directory parser sync

parser-run: parser-preflight
	@test -n "$(PDF)" || { echo "Usage: make parser-run PDF=path/to/file.pdf [EXTRACTOR=...]" >&2; exit 2; }
	@test -f "$(PDF)" || { echo "PDF not found: $(PDF)" >&2; exit 2; }
	$(UV) --directory parser run $(PYTHON) $(PARSER_RUNNER) "$(abspath $(PDF))" --extractor="$(EXTRACTOR)"

parser-run-azure:
	@$(MAKE) parser-run PDF="$(PDF)" EXTRACTOR=azure_document_intelligence

parser-run-legacy:
	@$(MAKE) parser-run PDF="$(PDF)" EXTRACTOR=legacy_pymupdf_text

parser-test: parser-sync
	PARSER_LLM_NORMALIZATION_ENABLED=false OPENROUTER_MODEL=openai/gpt-4.1-mini $(UV) --directory parser run pytest

parser-lint: parser-sync
	$(UV) --directory parser run ruff check . --config pyproject.toml
	$(UV) --directory parser run ruff format --check . --config pyproject.toml

app-preflight:
	@command -v "$(PNPM)" >/dev/null 2>&1 || { echo "pnpm not found in PATH (or set PNPM=/path/to/pnpm)" >&2; exit 1; }

app-dev: parser-preflight app-preflight
	$(PNPM) dev
