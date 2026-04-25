- State: PARSER_AND_UI_POLISH_COMPLETE
- Current phase: Phase B UI copy/reference polish complete after parser cleanup commit `25db1d5`
- Last update: 2026-04-25 14:45 UTC

## Progress log
- [x] Reviewed the current minimal quiz/review implementation and confirmed the three reported issues are split cleanly between parser normalization and UI rendering/copy.
- [x] Added the top-level `PLAN.md` section: `0.2 Polish plan — parser cleanup + calmer review UI details`.
- [x] Phase A parser cleanup completed in `25db1d5 fix: strip parser vote suffixes from options`.
- [x] Implemented Phase B in `components/question-review.tsx`:
  - clickable `http(s)` links in the explanation/references disclosure with `target="_blank"` and `rel="noopener noreferrer"`
  - URL detection for `referencesRaw`, string references, array references, and simple object references
  - readable non-URL reference text preserved line-by-line
  - user-facing `Needs review` copy replaced by `Review suggested`
  - compact plain-English review reasons from parser warnings, confidence, missing data, `needsReview`, and `reviewStatus`
  - small collapsed help explaining what `Review suggested` means
- [x] Kept the minimal answer-first flow: explanation/references remain hidden until answering, except no-option questions.
- [x] Scope respected: no parser, `.env`, secrets, provider config, DB local, `var/debug/`, or destructive cleanup changes.

## Verification
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest tests/test_normalizer.py tests/test_canonical_pipeline.py` ✅ (15 passed) [Phase A]
- `PATH="$HOME/.local/bin:$PATH" make parser-test` ✅ (50 passed) [Phase A]
- `PATH="$HOME/.local/bin:$PATH" PARSER_LLM_NORMALIZATION_ENABLED=false make parser-run-legacy PDF=var/uploads/az_104_sample_5p.pdf` ✅ smoke job `az_104_sample_5p-fbe8c2f4393d-20260425T143906Z`; 15 questions, 10 final answers, zero `Yes/No <label> (%)` option-text matches [Phase A]
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (3 files / 7 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅; Next build completed, with the known non-fatal ESLint plugin warning below
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ⚠️ blocked by preexisting missing `eslint-plugin-react-hooks` dependency

## Known issues / reminders
- `pnpm lint` / Next's lint step still reports the preexisting missing `eslint-plugin-react-hooks` dependency from `eslint-config-next/core-web-vitals`; not introduced by this slice.
- Existing pre-slice dirty/untracked files remain present (`PLAN.md`, `var/debug/`); this UI pass did not touch them.
