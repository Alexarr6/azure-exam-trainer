- State: PARSER_POLISH_COMPLETE_UI_NEXT
- Current phase: Phase A parser/normalizer cleanup complete; ready for UI copy/reference polish
- Last update: 2026-04-25 14:43 UTC

## Progress log
- [x] Reviewed the current minimal quiz/review implementation and confirmed the three reported issues are split cleanly between data normalization and UI rendering/copy.
- [x] Added a new top-level `PLAN.md` section: `0.2 Polish plan — parser cleanup + calmer review UI details`.
- [x] Parser plan: use an `implementer` subagent first to remove community vote/final-answer suffixes from normalized option text, preserve `final_answer`, add Yes/No + A-D regression tests, include a non-mangling negative case, and run a local reparse/normalized-output smoke.
- [x] UI plan: use `frontend.react-next` second to render references as clickable links, replace unexplained `Needs review` copy with `Review suggested`/`Check`, show concrete plain-English review reasons, and add one small collapsible help block without reintroducing noisy boxes.
- [x] Reiterated constraints: no `.env`, secrets, provider config, OpenRouter/Azure credential changes, DB reset, destructive cleanup, or `var/debug/` edits; agents use default/session model, not OpenRouter.
- [x] Implemented parser option-text cleanup for trailing ExamTopics/community-vote artifacts such as `Yes A (100%)`, `No B (100%)`, and answer-suffix variants like `No A (100%)`, while preserving `final_answer` / `is_correct`.
- [x] Added parser regression coverage for Yes/No options, flattened A-D options, canonical wrapped options, and negative cases where percentages appear legitimately inside option prose.
- [x] Kept LLM disabled for parser gates and did not call OpenRouter/Azure provider APIs.

## Verification
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest tests/test_normalizer.py tests/test_canonical_pipeline.py` ✅ (15 passed)
- `PATH="$HOME/.local/bin:$PATH" make parser-test` ✅ (50 passed)
- `PATH="$HOME/.local/bin:$PATH" PARSER_LLM_NORMALIZATION_ENABLED=false make parser-run-legacy PDF=var/uploads/az_104_sample_5p.pdf` ✅ smoke job `az_104_sample_5p-fbe8c2f4393d-20260425T143906Z`; 15 questions, 10 final answers, zero `Yes/No <label> (%)` option-text matches.
- `PATH="$HOME/.local/bin:$PATH" make parser-lint` ⚠️ ruff check passed, format check blocked by preexisting unformatted files outside this slice: `components/extractor/src/parser_extractor/azure_document_intelligence.py`, `tests/test_azure_document_intelligence_adapter.py`.

## Recommended next steps
1. Spawn `frontend.react-next` for clickable references and review-copy polish.
2. Final gate after UI: parser tests, `pnpm test`, `pnpm typecheck`, `pnpm build`, and optional lint with known caveats.

## Known issues / reminders
- `pnpm lint` may remain blocked by the preexisting missing `eslint-plugin-react-hooks` dependency.
- Existing pre-slice dirty/untracked files remain present (`AGENTS.md`, `var/debug/`); this planning pass did not touch them.
