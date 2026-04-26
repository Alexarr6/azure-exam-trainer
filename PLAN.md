## 0.4 Post-implementation re-audit — 2026-04-26 final assessment

### Verification result
All requested gates are green after commits `6eef6e2`, `7e6b64d`, `e83f65c`, and `7a5dd59`:
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (4 files / 17 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest` ✅ (51 passed)
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run ruff check .` ✅
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run ruff format --check .` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm exec prisma validate` ✅

### Findings closed
- Parser settings tests are now isolated from repo `.env` while runtime settings can still load `.env`.
- Lint is unblocked by `eslint-plugin-react-hooks`; Ruff format is green.
- `Question.confidenceReasons` is represented in Prisma, persisted from the parse payload, typed for UI, and surfaced as parser-specific review reasons when present.
- Parse failure persistence now clears old questions/options transactionally before marking an existing document `parse_failed`.
- Duplicate-fingerprint handling is narrowed to explicit low-value chrome/noise patterns and preserves real collisions with deterministic fingerprints.
- Review and practice preview share safe deterministic `FormattedExamText`; app-facing `Needs review` copy has been replaced with clearer review language; home metrics no longer double-count document and question semantics.
- `docs/DATA_CONTRACT.md` reflects current snapshot semantics, duplicate guardrail behavior, and confidence-reason persistence.

### Remaining non-blocking work
- P2: remove/quarantine unused mutating `createPracticeSession()` before implementing real practice session creation.
- P2: split `canonical_pipeline.py` into smaller parser modules in a maintenance slice, not as part of this green-gate stabilization.
- P2: add shared JSON fixture round-trips for TS/Python contract drift when contracts change again.
- P2: decide whether ignored `pnpm-lock.yaml` is intentional for long-term collaboration; current `package.json` is enough for this local prototype but less reproducible than a committed lockfile.

### Recommendation
Do not launch another implementer pass immediately. The prior P0/P1 issues are closed and all gates pass; hold remaining items for a deliberate next iteration.

## 0.3 Architecture/codebase audit — 2026-04-26 handoff

### Audit scope
Inspected repo status, planning docs, Prisma schema, Node persistence/upload paths, parser contracts/config/extractor/normalizer pipeline, Next app/components/styles, and test/tooling gates on branch `iter/003`. This is planning/audit only; no production code, `.env`, credentials, DB cleanup, provider config, OpenRouter/Azure settings, or `var/debug/` were touched.

### Verification snapshot from audit
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (4 files / 14 tests)
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest` ❌ (50 passed, 1 failed: `parser/tests/test_settings.py::test_parser_settings_load_expected_defaults` reads active repo `.env`, so defaults are not isolated)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅, but Next still reports the missing `eslint-plugin-react-hooks` lint integration warning
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ❌ missing `eslint-plugin-react-hooks`
- `uv --directory parser run ruff check .` ✅
- `uv --directory parser run ruff format --check .` ❌ would reformat `components/extractor/src/parser_extractor/azure_document_intelligence.py` and `tests/test_azure_document_intelligence_adapter.py`

### P0/P1 correctness and data-model risks

1. **P0 — Parser settings tests are environment-dependent**
   - Problem: `ParserSettings(...)` still loads repo-root `.env` by default, so unit tests expecting defaults can fail whenever `.env` enables LLM/OpenRouter/Azure settings.
   - Evidence: `parser/components/config/src/parser_config/settings.py:13-19`; failing gate `parser/tests/test_settings.py::test_parser_settings_load_expected_defaults` expected `llm_normalization_enabled is False` but got `True`.
   - Proposed change: update settings tests to pass `_env_file=None` for true defaults and use `monkeypatch.delenv`/explicit env cases for environment loading. Keep runtime `get_parser_settings()` reading `.env`; do not change provider credentials.
   - Risk/effort: low; test-only/config-test fix.
   - Execute: `implementer`.
   - Verify: `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest parser/tests/test_settings.py` then full `uv --directory parser run pytest`.

2. **P1 — Parser emits rich `confidenceReasons`, but DB/UI drops them**
   - Problem: parser and TS contract model per-question confidence reasons, but Prisma `Question` has no `confidenceReasons` JSON field and `persistParsedDocument()` does not store them; UI must infer generic reasons and cannot show parser-specific diagnostics.
   - Evidence: `lib/contracts.ts` has `confidenceReasons`; CLI payload emits `confidenceReasons`; `prisma/schema.prisma:38-62` has no field; `lib/documents.ts:88-112` does not persist it; `components/question-review.tsx:205-227` derives generic copy only.
   - Proposed change: add nullable/default JSON field on `Question` (e.g. `confidenceReasons Json?`), persist `question.confidenceReasons`, include it in `QuestionLike`, and prefer explicit reasons in review help while retaining fallback warnings.
   - Risk/effort: medium because it needs a Prisma migration and UI/data typing updates; no DB reset.
   - Execute: `implementer` for schema/persistence/tests, then `frontend.react` for display polish if needed.
   - Verify: `pnpm exec prisma validate`, `pnpm test`, `pnpm typecheck`, `pnpm build`.

3. **P1 — Parse failure can leave stale questions attached to a failed document**
   - Problem: successful reparse replaces questions, but `persistParseFailure()` updates an existing document to `parse_failed` without deleting old questions/options. A document can show failed status while stale old questions still exist.
   - Evidence: `app/api/documents/upload/route.ts:50-66` calls `persistParseFailure()` on parser errors; `lib/documents.ts:205-237` resets counts/status but does not delete child rows.
   - Proposed change: make failure persistence transactional and delete existing child options/questions for that document, mirroring the snapshot semantics of successful parse persistence.
   - Risk/effort: low-medium; straightforward persistence regression test.
   - Execute: `implementer`.
   - Verify: add/extend `tests/documents-persistence.test.ts`; run `COREPACK_HOME=/home/node/.cache/corepack pnpm test tests/documents-persistence.test.ts` and full `pnpm test`.

4. **P1 — Duplicate low-value fingerprint handling is safer than before, but too broad**
   - Problem: `findDuplicateLowValueFingerprints()` marks every no-option exact duplicate as low-value and `prepareQuestionsForPersistence()` skips all copies for that fingerprint. That solved footer/date chrome, but it can erase repeated no-option content entirely and has no explicit chrome/noise predicate.
   - Evidence: `lib/documents.ts:125-203`; parser source also filters chrome in `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py:35-43,138-145`.
   - Proposed change: tighten persistence fallback: either skip duplicate instances after the first unless the text matches known chrome/noise, or introduce `isLowValuePseudoQuestion()` with date/footer/page chrome patterns. Parser should remain the primary fix; persistence is the guardrail.
   - Risk/effort: medium; needs careful tests to avoid preserving the bad `/19/23` pseudo-question.
   - Execute: `implementer`.
   - Verify: focused persistence tests for duplicate footer chrome, duplicate real no-option stems, and same-fingerprint option collisions; then `pnpm test`.

### Maintainability/refactor opportunities

5. **Split the normalizer pipeline into smaller modules**
   - Problem: `canonical_pipeline.py` owns chrome detection, segmentation, assembly, LLM application, scoring handoff, and helper regexes. It is now the core parser brain and is getting hard to reason about safely.
   - Evidence: `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py:31-260+`.
   - Proposed change: small extraction only: `chrome.py`, `segmentation.py`, `assembly.py`, maybe `llm_application.py`, keeping public `normalize_canonical_document()` stable.
   - Risk/effort: medium; mechanical if covered by existing parser tests.
   - Execute: `implementer`.
   - Verify: `uv --directory parser run pytest parser/tests/test_canonical_pipeline.py parser/tests/test_llm_normalization.py` and full parser pytest.

6. **Unify duplicated TS/Python contract drift checks**
   - Problem: canonical/parse-job contracts exist in both TS Zod and Python Pydantic with camelCase/snake_case conversions but only partial fixture coverage.
   - Evidence: `lib/parser-backbone.ts`, `lib/contracts.ts`, `parser/components/contracts/src/parser_contracts/models.py`, `parser/components/contracts/src/parser_contracts/reboot.py`, `tests/contracts.test.ts`, `parser/tests/test_reboot_contracts.py`.
   - Proposed change: add shared JSON fixtures for canonical document, parse job, and parsed payload that both TS and Python tests validate. Do not generate schemas yet; fixture round-trips are enough for this iteration.
   - Risk/effort: low-medium.
   - Execute: `implementer`.
   - Verify: `pnpm test tests/contracts.test.ts tests/parser-backbone.test.ts` and `uv --directory parser run pytest parser/tests/test_reboot_contracts.py parser/tests/test_cli_pipeline.py`.

7. **Move deterministic UI formatting/linkification out of `question-review.tsx`**
   - Problem: formatting, reference serialization, linkification, quiz state, filters, and card rendering live in one client component. Reuse is blocked: `QuestionCard` preview still renders single-paragraph text.
   - Evidence: `components/question-review.tsx:38-190,239-423`; `components/ui.tsx:214-255`.
   - Proposed change: extract `FormattedExamText`, `formatExamText`, and reference linkification into a small shared component/helper; keep `QuestionReviewList` focused on interaction state.
   - Risk/effort: low-medium.
   - Execute: `frontend.react`.
   - Verify: `pnpm exec vitest run tests/exam-text-formatting.test.ts`, `pnpm typecheck`, `pnpm build`.

8. **Retire or quarantine unused mutating practice helper**
   - Problem: `createPracticeSession()` is unused after the practice preview fix, but remains in `lib/documents.ts` and writes to DB. Future UI work could accidentally reintroduce GET-side effects.
   - Evidence: `lib/documents.ts:239-258`; only textual references remain outside the function.
   - Proposed change: remove it until real practice sessions are implemented, or move it to `lib/practice.ts` with an explicit server-action/API-only call path and tests.
   - Risk/effort: low.
   - Execute: `implementer`.
   - Verify: `pnpm typecheck`, `pnpm test`, grep for `createPracticeSession`.

### UI/data presentation consistency

9. **Practice preview still uses old `QuestionCard` presentation**
   - Problem: `/documents/[id]` has the improved interactive review surface, but `/practice` preview uses `QuestionCard`, which still truncates/prints stems as one `<p>` and can show old `Needs review` chip copy from shared `getQuestionWarnings()`.
   - Evidence: `app/practice/page.tsx:117`; `components/ui.tsx:214-255`; `components/ui.tsx:77-85`.
   - Proposed change: reuse the shared formatted text renderer in `QuestionCard`, replace user-facing shared `Needs review` with `Review suggested`, and keep preview answer hiding intentional.
   - Risk/effort: low.
   - Execute: `frontend.react`.
   - Verify: `pnpm typecheck`, `pnpm build`; ideally add a small test around warning labels/formatting helpers.

10. **Review stats can double-count and mix document/questions semantics**
   - Problem: home `Needs review` metric adds `lowConfidenceCount` plus `1` for each document with status `needs_review`, mixing question counts and document counts.
   - Evidence: `app/page.tsx:8-10`.
   - Proposed change: show separate metrics (`Questions needing review`, `Documents needing review`) or count only question-level review issues.
   - Risk/effort: low.
   - Execute: `frontend.react`.
   - Verify: `pnpm typecheck`, `pnpm build`.

11. **Answer buttons need small accessibility hardening**
   - Problem: answer buttons keep firing after locked answer selection and their `aria-label` only says `Choose option A`, omitting option text. Visual state is good, but screen-reader context can be better.
   - Evidence: `components/question-review.tsx:355-365` and locked state in `selectAnswer()` at `253-255`.
   - Proposed change: include option text/result in accessible label, add `disabled` or `aria-disabled` after answer selection while keeping selected/correct states readable, and test keyboard behavior manually.
   - Risk/effort: low.
   - Execute: `frontend.react`.
   - Verify: `pnpm typecheck`, `pnpm build`, manual keyboard smoke.

### Dead/unused files/classes/functions/docs drift

12. **Docs are stale against implemented reality**
   - Problem: `docs/DATA_CONTRACT.md` still says Azure DI, LLM fallback, and frontend review UX are out of scope, while all have been at least partially implemented/planned in this iteration.
   - Evidence: `docs/DATA_CONTRACT.md:45-46` and `docs/DATA_CONTRACT.md:170-174`; implementation exists in `parser/components/extractor/src/parser_extractor/azure_document_intelligence.py`, LLM seam/provider files, and frontend review components.
   - Proposed change: update docs to say Phase 1/reboot baseline is now implemented, mark legacy parser as fallback, and list current limitations instead of stale out-of-scope bullets.
   - Risk/effort: low.
   - Execute: `implementer` or architect doc pass.
   - Verify: `git diff --check`.

13. **Tooling/local artifact hygiene needs explicit ignore/audit**
   - Problem: local tree contains `.next`, `tsconfig.tsbuildinfo`, parser `.venv`, `parser/.pytest_cache`, `parser/.ruff_cache`, `var/db`, uploads, and untracked `var/debug/`. Git currently shows `?? var/debug/`, which should not become part of handoffs.
   - Evidence: `git status --short --branch` shows `?? var/debug/` and modified `PLAN.md`.
   - Proposed change: verify `.gitignore` covers generated artifacts including `var/debug/`; do not delete local user/debug artifacts without approval.
   - Risk/effort: low.
   - Execute: `implementer`.
   - Verify: `git status --short --ignored` and `git diff --check`.

### Test coverage and tooling gaps

14. **Lint is structurally blocked**
   - Problem: `eslint-config-next/core-web-vitals` references `eslint-plugin-react-hooks`, but `package.json` lacks it.
   - Evidence: `package.json:25-36`; `pnpm lint` exits 2 with missing `eslint-plugin-react-hooks`.
   - Proposed change: add the matching `eslint-plugin-react-hooks` dev dependency via pnpm and commit lockfile update; then run lint and address any real lint findings separately.
   - Risk/effort: low; dependency-only first commit.
   - Execute: `implementer`.
   - Verify: `COREPACK_HOME=/home/node/.cache/corepack pnpm lint`.

15. **Python formatting gate is known red**
   - Problem: `ruff check` passes, but `ruff format --check` would reformat two files.
   - Evidence: audit command output: `components/extractor/src/parser_extractor/azure_document_intelligence.py`, `tests/test_azure_document_intelligence_adapter.py`.
   - Proposed change: run `uv --directory parser run ruff format components/extractor/src/parser_extractor/azure_document_intelligence.py tests/test_azure_document_intelligence_adapter.py` as a formatting-only commit.
   - Risk/effort: low.
   - Execute: `implementer`.
   - Verify: `uv --directory parser run ruff format --check .`.

### Bounded execution plan for this iteration

Atomic commit sequence:
1. `chore(tooling): unblock lint and python format gates` — add `eslint-plugin-react-hooks`; run Ruff format on the two listed files only.
2. `test(parser): isolate settings tests from repo env` — fix `ParserSettings` tests without touching `.env` or provider behavior.
3. `fix(persistence): clear stale questions on parse failure` — transactional delete + regression test.
4. `fix(persistence): tighten duplicate low-value question guard` — safer predicate/skip semantics + regression tests.
5. `feat(model): persist parser confidence reasons` — Prisma migration, persistence/types/tests; no DB reset.
6. `refactor(parser): split normalizer chrome/segmentation helpers` — small mechanical extraction only after tests are green.
7. `refactor(ui): share formatted exam text and align preview copy` — move formatter/linkifier, update `QuestionCard`/practice preview, small a11y improvements.
8. `docs: align parser/data contract docs with current implementation`.

Do **not** do in this iteration:
- no `.env`, secrets, provider config, OpenRouter/Azure credentials, long external/provider parses, DB reset/destructive cleanup, or `var/debug/` edits;
- no broad product redesign, new UI framework, auth/multiuser, or full practice engine;
- no generated-schema rewrite or large parser algorithm replacement.

### Handoff prompt — implementer
You are the implementer for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`. Follow repo `AGENTS.md`. Do not touch `.env`, secrets, provider config, OpenRouter, Azure credentials, DB reset/destructive cleanup, or `var/debug/`; use the default/session model. Start from `PLAN.md` section `0.3 Architecture/codebase audit — 2026-04-26 handoff`. Implement only the backend/tooling/doc-safe slices in small atomic commits: add missing `eslint-plugin-react-hooks` and run Ruff format on only the two reported files; isolate `ParserSettings` tests from repo `.env`; make `persistParseFailure()` clear old questions/options transactionally with regression coverage; tighten duplicate low-value fingerprint handling without reintroducing `/19/23, 8:47 AM`; persist parser `confidenceReasons` via Prisma JSON field/migration and Node tests; optionally split `canonical_pipeline.py` helpers mechanically if gates are green; update stale docs. Do not implement UI polish except type/data plumbing needed for confidence reasons. Verification: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `uv --directory parser run pytest`, `uv --directory parser run ruff check .`, `uv --directory parser run ruff format --check .`. Report any blockers honestly.

### Handoff prompt — frontend.react
You are the frontend.react-next subagent for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`, after the implementer/tooling/persistence pass. Follow repo `AGENTS.md`. Do not touch `.env`, secrets, provider config, OpenRouter, Azure credentials, parser code, Prisma migrations, DB reset/destructive cleanup, or `var/debug/`; use the default/session model. Implement only the UI/data-presentation slices from `PLAN.md` section `0.3`: extract `FormattedExamText`/formatting and reference linkification from `components/question-review.tsx` into shared reusable code; reuse formatted rendering in `components/ui.tsx` `QuestionCard`/practice preview; replace remaining user-facing `Needs review` with `Review suggested`; fix home review metric double-counting; improve answer button accessibility labels/locked state without redesigning the minimal quiz flow. Verification: `pnpm exec vitest run tests/exam-text-formatting.test.ts`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm lint` if the implementer unblocked it.

## 0.0 Frontend formatting/readability handoff — deterministic text layout, no content invention

### Context
After re-parsing, the `No B (100%)` option contamination is gone. The next trust/readability issue is presentation: long Azure exam stems and explanations still arrive as plain strings, sometimes flattened, so requirements/statements/steps can be hard to read. This is a frontend formatting slice only. Do **not** ask an LLM to rewrite text, and do **not** invent or summarize missing content.

### Current UI findings
- `components/question-review.tsx` renders `question.questionText` and `question.explanation` as single `<p>` nodes with `white-space: pre-wrap`; this preserves existing newlines but does not recover obvious flattened exam structures.
- `ReferencesBlock` already renders references line-by-line and linkifies `http(s)` URLs safely with React text nodes/anchors.
- `.answer-option` currently uses `grid-template-columns: auto minmax(0, 1fr) auto`; labels are not fixed-width, and the state badge can compete with long option text on desktop. Mobile already moves `.answer-state-label` to a full row.
- `components/ui.tsx` still has `OptionList`/`QuestionCard` preview/detail surfaces that use the same auto label column and single-paragraph question/explanation rendering. The document review path is the priority, but shared preview should not regress if touched.
- App-facing text shape is still the normalized question contract: `questionText: string`, `options[].text: string`, `explanation: string | null`, `referencesRaw` / `references`; no parser/schema change is needed for this slice.

### Scope
In scope for `frontend.react` / `frontend.react-next`:
1. Add a small deterministic formatter in `components/question-review.tsx` or a tiny shared helper used by it.
2. Apply formatted rendering to question stems and explanations in the interactive review card; optionally reuse it in `QuestionCard` preview/detail only if the diff stays small.
3. Improve answer option and detail layout CSS in `app/globals.css`.
4. Keep all rendering safe: React escaping only, no raw HTML, no markdown parser, no `dangerouslySetInnerHTML`, no LLM calls.

Out of scope:
- No parser/provider/config changes, no `.env`, no Azure/OpenRouter credentials, no DB reset/cleanup, no `var/debug/`.
- No broad redesign, no new UI framework, no semantic rewriting/summarization, no inferred missing requirements.

### Deterministic formatting approach
Implement a helper with behavior like `formatExamText(text): FormattedTextBlock[]` and a renderer like `<FormattedExamText text={...} fallback="..." />`. Keep types local unless reuse is trivial.

Rules:
1. Normalize line endings and trim only outer whitespace; preserve internal wording exactly.
2. If the text already contains meaningful newlines, respect them as primary boundaries. Do not collapse user/source line breaks.
3. If text is one flattened line, split only on high-confidence exam markers, inserting boundaries before markers such as:
   - `Requirement 1:`, `Requirement 2:` / `Requirements:`
   - `Statement 1:`, `Statement 2:` / `Statements:`
   - `Box 1:`, `Box 2:`
   - `Step 1:`, `Step 2:`
   - `Task 1:`, `Task 2:`
   - existing bullet starts like `- `, `• ` when they appear after sentence/label boundaries
4. For semicolon-separated lists, split into bullets **only** when the preceding text clearly labels a list (`requirements`, `statements`, `steps`, `tasks`, `conditions`, `criteria`) and there are at least two semicolon items. Otherwise leave normal prose alone.
5. Render list-like groups as `<ul className="formatted-list">` with `<li>` items when lines start with requirement/statement/box/step/task markers or bullet markers. Keep the marker text in the item (`Requirement 1: ...`) so no meaning is lost.
6. Render normal prose chunks as paragraphs. Do not split every sentence; that gets choppy and risks changing meaning.
7. Leave URLs/reference linkification behavior as-is in `ReferencesBlock`; do not run the exam formatter over references unless there is a clear safe reason.

Suggested block model:
```ts
type FormattedTextBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] };
```

### Layout/alignment improvements
1. Answer options:
   - Change `.answer-option` to a stable label column, e.g. `grid-template-columns: 2rem minmax(0, 1fr) max-content;`.
   - Add an explicit class to the option label if useful (`answer-option-label`) with fixed width, tabular-ish alignment, and no shrink.
   - Ensure option text uses `min-width: 0; overflow-wrap: anywhere;` so long Azure service names/URLs wrap instead of forcing horizontal scroll.
2. State badge:
   - Keep badge visually secondary and prevent it from crushing text. On medium/small widths, move `.answer-state-label` to its own row aligned after the text (`grid-column: 2 / -1`) or full width on mobile.
   - Prefer `justify-self: end` on desktop and `justify-self: start` once it wraps.
3. Details/explanation:
   - Add `.formatted-text` / `.formatted-list` styles: max-width `var(--content-max)`, readable gaps, `overflow-wrap: anywhere`, list padding, and no extra bottom margin on the last child.
   - Keep `.question-details-content` calm; no new large cards.
4. Shared `OptionList` in `components/ui.tsx` can mirror the fixed label column (`2rem minmax(0, 1fr) max-content`) if touched, for consistency.

### Exact implementation steps for frontend.react
1. In `components/question-review.tsx`, add pure formatting helpers near `LinkifiedText`:
   - `normalizeExamTextInput`
   - `splitFlattenedExamText`
   - `buildFormattedTextBlocks` / `formatExamText`
   - `FormattedExamText` renderer
2. Replace:
   - `<p id=... className="question-text">{question.questionText}</p>` with a labelled wrapper that preserves the same `id`, e.g. `<div id=... className="question-text"><FormattedExamText text={question.questionText} /></div>`.
   - explanation `<p>{question.explanation?.trim() || 'Explanation missing'}</p>` with `<FormattedExamText text={question.explanation} fallback="Explanation missing" />`.
3. For answer option markup, wrap the label/text in classes if needed:
   - `<strong className="answer-option-label">{option.label}.</strong>`
   - `<span className="answer-option-text">{option.text}</span>`
4. Update `app/globals.css` for `.formatted-text`, `.formatted-list`, `.answer-option-label`, `.answer-option-text`, `.answer-state-label`, `.answer-option`, and optionally `.option` / `.option-list` parity.
5. Run `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck`, `pnpm test`, and `pnpm build`; run lint only if the known `eslint-plugin-react-hooks` blocker is resolved or report the same preexisting blocker honestly.

### Acceptance criteria
- Existing source newlines in question/explanation text remain visible.
- Flattened `Requirement 1:` / `Statement 1:` / `Box 1:` / `Step 1:` style content becomes readable lines or bullets without changing words.
- Clearly labeled semicolon requirement/statement lists become bullets; ordinary prose with semicolons does not get mangled.
- No raw HTML/markdown injection and no LLM/API rewriting.
- Answer labels align in a fixed-width column; long answer text wraps cleanly without horizontal scroll.
- Correct/incorrect state badges do not squeeze long option text and move below/right responsively.
- Explanations/details remain readable inside the existing disclosure and the minimal quiz flow stays calm.
- Typecheck/test/build pass, or any preexisting lint-only blocker is reported accurately.

### Handoff prompt for frontend.react
You are the frontend.react-next subagent for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`. After re-parsing, the `No B (100%)` issue is gone; improve formatting/readability only. Do not touch `.env`, secrets, provider config, OpenRouter, Azure credentials, parser code, DB reset/destructive cleanup, or `var/debug/`; use the default/session model. In `components/question-review.tsx` add a deterministic safe text formatter for question/explanation strings: preserve existing newlines; split only high-confidence exam markers (`Requirement 1:`, `Statement 1:`, `Box 1:`, `Step 1:`, bullets); bullet clearly labeled requirement/statement/step lists including safe semicolon-separated lists; keep normal prose as paragraphs; React-escape everything, no raw HTML/markdown/LLM. Improve option layout in `app/globals.css`: fixed-width option label column, long text wraps, answer state badge does not crush text and moves below/right responsively, details/explanations remain readable. Keep the minimal answer-first UI; no redesign. Run typecheck, tests, and build; report lint honestly if still blocked by missing `eslint-plugin-react-hooks`.

## 0.1 Urgent blocker plan — duplicate fingerprints from PDF footer/date chrome

### Executive decision
This upload blocker takes priority over the earlier 0.2 polish work. The root cause is a bad parse payload: repeated PDF chrome such as `/19/23, 8:47 AM` is being emitted as empty pseudo-questions with no options, producing duplicate `fingerprintQuestion(questionText, optionTexts)` values inside the same document. Fix the parser source first, then harden persistence so one bad parse cannot crash the whole upload with a Prisma unique constraint.

### Scope
In scope:
1. Parser/segmentation cleanup so recurrent footer/date/page chrome is ignored and never emitted as a question.
2. Persistence hardening in `persistParsedDocument()`/question creation so duplicate fingerprints within one parse payload are handled gracefully instead of 422ing the upload.
3. Regression tests for the observed sample pattern and duplicate-fingerprint persistence behavior.

Out of scope:
- No `.env`, secrets, provider config, OpenRouter, Azure credentials, DB reset/destructive cleanup, or `var/debug/` edits.
- No long external/provider parses for this fix; use unit/fixture-style tests and existing local artifacts only if needed for inspection.

### Diagnosis to preserve
- Latest artifact inspected by parent: `parser/var/parser/1777202290191-az_104_sample_10p-bf5946f467f4-20260426T111810Z/normalized_questions.json`.
- It contains 31 questions with duplicate fingerprints at ordinals `[4, 7, 10, 13, 16, 19, 21, 26, 29]`.
- The duplicated pseudo-question text is `/19/23, 8:47 AM` with no options.
- Current failure: `Invalid prisma.question.create()` unique constraint on `(documentId,fingerprint)` for document `cmobhketr0000m36imrr883m6`.

### Phase A — parser source fix
Recommended subagent: **implementer**.

Tasks:
1. Inspect canonical segmentation/normalization paths that decide whether a text block becomes a question. Likely starting points:
   - `parser/components/normalizer/src/parser_normalizer/questions.py`
   - `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
   - related parser tests in `parser/tests/`.
2. Add a conservative chrome filter for recurrent footer/date/page fragments such as `/19/23, 8:47 AM`, standalone page/date/time strings, and repeated low-content blocks.
3. Ensure empty/no-option pseudo-questions are not emitted unless they contain a real exam stem that passes existing question-shape checks.
4. Add a regression test using the sample pattern so `/19/23, 8:47 AM` is ignored and normalized output does not contain duplicate low-value pseudo-questions.

Acceptance criteria:
- The parser does not emit `/19/23, 8:47 AM` or similar recurrent footer/date/page chrome as a question.
- The normalized output for this pattern has no empty/no-option pseudo-question duplicates.
- Legitimate real questions without options, if any, are not broadly discarded by an over-aggressive regex.

### Phase B — persistence hardening
Tasks:
1. In the document persistence path, detect duplicate fingerprints within a single normalized payload before creating `Question` rows.
2. Recommended behavior:
   - skip exact duplicate low-value/pseudo questions with a warning/note;
   - if two duplicate fingerprints are genuinely distinct questions, recompute/suffix a stable fingerprint only for that collision and record a warning/note.
3. Do not let duplicate fingerprints in one payload fail the whole upload. The upload should complete with clear diagnostics instead of throwing the Prisma unique constraint.
4. Add a regression test that feeds duplicate same-document fingerprints and asserts persistence does not crash.

Acceptance criteria:
- Exact duplicate pseudo-questions are skipped or safely de-duplicated.
- Genuinely distinct same-fingerprint questions are preserved with stable collision handling.
- Warnings/notes make the normalization/persistence decision inspectable.
- The unique `(documentId,fingerprint)` constraint remains useful; do not remove it as the fix.

### Verification gate
Run targeted checks first, then full gates:
```bash
uv --directory parser run pytest parser/tests/test_normalizer.py parser/tests/test_canonical_pipeline.py
COREPACK_HOME=/home/node/.cache/corepack pnpm test
COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck
COREPACK_HOME=/home/node/.cache/corepack pnpm build
```
Optional/honest:
```bash
COREPACK_HOME=/home/node/.cache/corepack pnpm lint
```
Known caveat: lint may still be blocked by the preexisting missing `eslint-plugin-react-hooks`; report it honestly if unchanged.

### Handoff prompt for implementer
You are the implementer for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`. Urgent blocker: uploading/parsing `az_104_sample_10p.pdf` can fail with Prisma unique constraint `(documentId,fingerprint)` because the parser emits repeated PDF chrome as questions: `/19/23, 8:47 AM` with no options, duplicate ordinals `[4, 7, 10, 13, 16, 19, 21, 26, 29]` in `parser/var/parser/1777202290191-az_104_sample_10p-bf5946f467f4-20260426T111810Z/normalized_questions.json`. Do not touch `.env`, secrets, provider config, OpenRouter, Azure credentials, DB reset/destructive cleanup, or `var/debug/`; use the default/session model and do not request OpenRouter. Fix the parser so recurrent footer/date/page chrome and empty/no-option pseudo-questions like `/19/23, 8:47 AM` are not emitted. Then harden persistence so duplicate fingerprints within one parse payload do not crash the upload: skip exact duplicate low-value pseudo-questions, or suffix/recompute only if genuinely distinct, with warnings/notes. Add regression tests for the sample footer/date pattern and duplicate-fingerprint persistence behavior. Run targeted parser tests, then `pnpm test`, `pnpm typecheck`, and `pnpm build`; report lint honestly if attempted. Do not do long external/provider parses.

## 0.2 Polish plan — parser cleanup + calmer review UI details

### Executive decision
Alex is right to pause before bigger interactions. The current minimal quiz/review UI is close, but three details will keep making the app feel untrustworthy if they are left as cosmetic bugs. Fix them as **two small, ordered slices**: parser/normalizer first, then UI. Do not hide parser contamination in React; clean the data at the source and let the UI explain remaining review signals like a human would.

### Scope
In scope:
1. Parser/normalizer cleanup for option text contaminated by community vote / suggested answer suffixes, e.g. `B. No B (100%)` should become option text `No`, while `finalAnswer` remains `B`.
2. Focused parser tests for both Yes/No-style options and standard A-D options.
3. A manual reparse smoke check against the latest Azure Document Intelligence sample/artifact after parser tests pass.
4. UI polish in `components/question-review.tsx` and small shared helpers/styles only:
   - clickable references in the explanation/references disclosure;
   - rename unclear `Needs review` language to something friendlier such as `Review suggested` or `Check`;
   - show concrete review reasons in plain English;
   - add a small collapsible help/explanation, not another loud dashboard/card stack.

Out of scope:
- No `.env`, secrets, provider config, OpenRouter, Azure credentials, DB reset, destructive cleanup, or `var/debug/` edits.
- No broad product redesign, no new UI framework, no practice-engine work, no schema/migration unless a real typed-field blocker appears.
- No agent model override; agents use the default/session model, not OpenRouter.

### Phase A — implementer: parser/normalizer source fix
Recommended first subagent: **implementer**.

Tasks:
1. Inspect the normalizer paths that parse answers/options:
   - `parser/components/normalizer/src/parser_normalizer/questions.py`
   - `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
   - existing tests in `parser/tests/test_normalizer.py` and `parser/tests/test_canonical_pipeline.py`.
2. Add a small normalization helper near option parsing that strips only trailing community/final-answer artifacts from option text, for example:
   - `No B (100%)` -> `No` when option label is `B` and final/community vote suffix is `B (100%)`;
   - `Yes A (100%)` -> `Yes` for option `A`;
   - tolerate vote percentages and whitespace;
   - do **not** strip legitimate answer text that merely contains letters A-D inside normal prose.
3. Preserve `final_answer` / `finalAnswer` exactly from the real answer line or detected final-answer block. The cleanup is for option display text only.
4. Add regression tests before/with the fix:
   - Yes/No options contaminated by suffixes, e.g. `A. Yes A (100%)`, `B. No B (100%)`, `Answer: B`;
   - standard A-D options with a contaminated correct option;
   - a negative case where option text legitimately contains `A`/`B` prose and must not be mangled.
5. Run a parser smoke manually after tests pass using an existing local sample/artifact path, without editing or deleting `var/debug/`:
   - either parse `var/uploads/az_104_sample_5p.pdf` / relevant uploaded sample through the parser CLI, or inspect a generated `normalized_questions.json` in `parser/var/parser/...` from a new local run;
   - confirm no option text contains patterns like `No B (100%)` / `No A (100%)`, while `final_answer` is still populated.

Acceptance criteria:
- Contaminated option suffixes are removed in normalized output, not just hidden in the UI.
- `final_answer` remains correct and option `is_correct` still matches it.
- Parser regression tests cover Yes/No and A-D examples.
- No real Azure/OpenRouter/LLM calls are required by automated tests.

### Phase B — frontend.react-next: references + review copy polish
Recommended second subagent: **frontend.react-next**, only after Phase A passes.

Tasks:
1. Make references clickable in `components/question-review.tsx`:
   - replace the current `<p>{formatReferences(...)}</p>` rendering with structured rendering;
   - detect URL strings inside `referencesRaw`, `references` arrays, and simple object/string fallbacks;
   - render URLs as `<a href target="_blank" rel="noreferrer">` and keep non-URL reference text readable;
   - preserve line breaks / list spacing.
2. Replace unclear `Needs review` copy:
   - filter label: prefer `Check` or `Review suggested` over `Needs review`;
   - chip label: prefer `Review suggested`;
   - empty/filter copy should say these are questions worth checking, not broken questions.
3. Explain concrete reasons in plain English:
   - map warnings to user-facing reasons like `Low confidence from parser`, `No correct answer detected`, `No options detected`, `No explanation detected`, `No references detected`;
   - include the current confidence percentage when available;
   - keep this in the question card/details area, not as a big warning box.
4. Add one small collapsible help block near the filter/chips:
   - summary: `What does Review suggested mean?`
   - body: explain that the parser is flagging questions where data may be missing or uncertain and the user can still answer/review them.
5. Do **not** bring back the noisy quality dashboard/cards Alex disliked. Keep the answer-first minimal flow.

Acceptance criteria:
- Reference URLs are clickable from the disclosure after answering.
- The UI no longer shows unexplained `Needs review` copy.
- Users can understand why a question is flagged and what to do next.
- The page remains visually calm: no new large warning boxes or metrics grid.

### Verification gate
Run, in this order:
```bash
uv --directory parser run pytest parser/tests/test_normalizer.py parser/tests/test_canonical_pipeline.py
COREPACK_HOME=/home/node/.cache/corepack pnpm test
COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck
COREPACK_HOME=/home/node/.cache/corepack pnpm build
```
Optional/honest:
```bash
COREPACK_HOME=/home/node/.cache/corepack pnpm lint
```
Known caveat: lint may still be blocked by the preexisting missing `eslint-plugin-react-hooks`; report it honestly if unchanged.

### Recommended order / handoff
1. **implementer** fixes parser/normalizer contamination and adds tests.
2. Same implementer performs parser-only smoke on a local sample/artifact and documents result.
3. **frontend.react-next** applies UI copy/reference polish against the cleaner data.
4. Final verification: parser tests, web tests, typecheck, build; lint if environment permits.
5. Update `STATUS.md`, `RESULTS.md`, and `logs/iterations/003.md` with exact commits/tests.

### Handoff prompt for implementer
You are the implementer for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`. Do not touch `.env`, secrets, provider config, OpenRouter, Azure credentials, DB reset logic, or `var/debug/`. Agents use the default/session model, not OpenRouter. Fix parser/normalizer option contamination where community vote/final-answer suffixes leak into option text (`B. No B (100%)` should normalize option B text to `No`, while preserving `final_answer = B`). Work in `parser/components/normalizer/src/parser_normalizer/questions.py` and/or `canonical_pipeline.py` as needed. Add tests covering Yes/No and A-D examples plus a negative non-mangling case. Run parser tests, then a local parser smoke against an existing sample/artifact without deleting debug files. Do not implement UI in this pass.

### Handoff prompt for frontend.react-next
You are the frontend.react-next subagent for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`, after parser contamination has been fixed. Do not touch `.env`, secrets, provider config, OpenRouter, Azure credentials, DB reset logic, parser code, or `var/debug/`. Agents use the default/session model, not OpenRouter. Polish `components/question-review.tsx` and small shared UI helpers/styles so references in the explanation/references disclosure are clickable, `Needs review` becomes clear friendly copy (`Review suggested`/`Check`), concrete review reasons are shown in plain English, and a small collapsible help explains what review suggested means. Keep Alex's preferred minimal answer-first flow; do not add more dashboard cards or big warning boxes.


## 0. UI improvement plan — MVP-professional product shell and review surface

### Executive decision
The parser is now good enough to stop treating the app like a debug harness. The next slice should be a frontend-significant UI pass: **planner -> frontend architect -> frontend.react-next**. Keep it MVP-professional: stronger hierarchy, better navigation, readable long questions, and fast quality signals. Do **not** redesign backend parsing, `.env`, provider config, Prisma schema, or `var/debug/` in this slice.

### Scope
In scope:
1. Redesign the product shell and navigation across `/`, `/documents/[id]`, and `/practice`.
2. Turn upload/ingest into a clear workflow with parse status, success/error states, and next actions.
3. Replace flat document/question cards with scannable quality-first layouts.
4. Surface confidence, review state, warnings/reasons, counts, and missing fields without requiring raw debug files.
5. Improve empty, loading/pending, error, and review-needed states.
6. Keep implementation within existing Next.js 15 App Router + React 19 + Prisma/SQLite patterns.

Out of scope:
- No parser, Azure/OpenRouter, `.env`, credentials, or provider changes.
- No destructive DB reset or local data cleanup.
- No new external UI framework unless frontend architect makes a very strong case; CSS modules/global CSS and small reusable components are enough.
- No full practice engine rebuild; `/practice` gets a credible hub/preview, not a whole exam simulator.

### Screens and components to redesign

#### Shared shell
- Add an app-level header/nav with product name, primary links: `Documents`, `Practice`, optionally `Review`.
- Add a dashboard-style page structure: hero/status summary, primary action, secondary navigation.
- Introduce reusable UI primitives instead of repeated inline styles:
  - `AppShell` / `TopNav`
  - `PageHeader`
  - `MetricCard`
  - `StatusBadge` with semantic variants
  - `ConfidenceBadge` / confidence meter
  - `EmptyState`
  - `Callout` / warning panel
  - `QuestionCard`
  - `OptionList`

#### `/` ingest + document list
- Replace generic upload card with a guided ingest panel:
  - step copy: upload -> parse -> review -> practice;
  - exam code/file inputs;
  - submit disabled/pending state;
  - parse progress copy while `fetch` is running;
  - success panel with direct link to parsed document;
  - error panel with retry guidance and raw error text kept readable.
- Add overview metrics above recent documents:
  - total documents;
  - total parsed questions;
  - needs-review count / low-confidence count;
  - latest parse status.
- Document cards should show title, filename, status, question count, low-confidence count, updated date if available, and clear CTA: `Review questions`.
- Empty state: explain what to upload and what the app will produce.

#### `/documents/[id]` document review
- Add a sticky-ish document summary/header with:
  - title/file;
  - status badge;
  - page count;
  - detected questions;
  - low-confidence/review count;
  - parser version if available;
  - CTA to practice hub filtered by document.
- Add quality/readiness panel:
  - high-confidence vs review-needed summary;
  - warnings/reasons where available from persisted fields;
  - if no explicit warning data exists, derive visible signals from `parseConfidence`, `needsReview`, missing answer/explanation/references/options.
- Redesign question list for long content:
  - two-level hierarchy: compact metadata row + readable body;
  - long stems use generous line-height and width constraints;
  - options grouped in clear answer blocks;
  - correct answer visually marked but not noisy;
  - explanation/references in secondary panels;
  - missing fields shown as review warnings, not bland “Not detected” text.
- Add lightweight review filters if feasible without backend changes:
  - all; needs review; low confidence; missing answer; missing references.
  If server/client state gets too large for the slice, architect may defer filters and specify them as next iteration.
- Empty state: document parsed but zero questions -> clear error/reparse guidance.

#### `/practice` hub
- Make it a training dashboard, not a dump:
  - document selector with status/count metadata;
  - readiness warning when selected document has low confidence/review items;
  - session preview in compact cards;
  - primary CTA copy like `Start practice` can remain disabled/non-functional if the underlying flow is only preview, but do not fake completed functionality.
- Empty state when no parsed/approved docs exist.

### Required states
- Empty: no documents; no questions; no practice-ready documents.
- Loading/pending: upload/parse in progress in `UploadForm`; avoid duplicate submit.
- Success: parsed document with direct link and next action.
- Error: upload/parse failure with readable message and retry path.
- Review-needed: low confidence, missing answers/options/explanations/references, `needsReview=true`, or non-approved document status.
- Degraded data: show `n/a`/missing fields as explicit warnings instead of pretending all is fine.

### Acceptance criteria
1. The app has a coherent shell/nav and feels like a small product rather than raw debug pages.
2. A user can upload a PDF, see parse state, and jump directly to the parsed document on success.
3. The home page communicates document inventory and parse quality at a glance.
4. The document page makes long questions readable and review priorities obvious within 5 seconds.
5. Confidence/review/missing-data signals are visible without opening debug artifacts.
6. Practice hub clearly communicates what can be practiced and what is only preview.
7. No parser/provider/credential/`.env`/`var/debug/` changes.
8. Existing tests still pass; typecheck passes; build is attempted if viable; lint result is reported honestly, including the existing missing `eslint-plugin-react-hooks` blocker if it persists.

### Verification commands
Use the repo package manager and avoid network/provider calls:
```bash
COREPACK_HOME=/home/node/.cache/corepack pnpm test
COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck
COREPACK_HOME=/home/node/.cache/corepack pnpm build
COREPACK_HOME=/home/node/.cache/corepack pnpm lint
```
Expected note: `pnpm lint` may still fail until `eslint-plugin-react-hooks` is added/fixed; if it fails with that exact dependency error, document it as preexisting and do not bury the result.

### Recommended pipeline / handoff
1. **Human gate:** Alex approves this UI plan.
2. **frontend architect pass (`frontend`)**
   - Produce a concrete UI spec for the three routes, component inventory, information architecture, state matrix, and data-field mapping from current Prisma/lib return shapes.
   - Decide whether filters on `/documents/[id]` are in-slice or next-slice.
   - Keep the implementation path compatible with App Router server components plus small client islands.
3. **React constructor pass (`frontend.react-next`)**
   - Implement the approved spec only.
   - Prefer reusable components and global CSS/design tokens over scattered inline styles.
   - Keep commits atomic and do not touch backend/parser/provider files unless required for typed read-only UI data exposure and explicitly documented.

### Handoff prompt for frontend architect
You are the frontend architect for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`. Alex confirmed parsing now works after commit `207bc10 fix: replace document questions on reparse`; the next goal is an MVP-professional UI pass. Do not implement product code. Produce a spec/handoff for `frontend.react-next` covering `/`, `/documents/[id]`, `/practice`, shared shell/components, empty/loading/error/review states, confidence/warning display, navigation, acceptance criteria, and verification. Constraints: Next.js 15 App Router + React 19 + Prisma/SQLite; no OpenRouter for agents; do not touch `.env`, secrets, parser/provider config, or `var/debug/`; avoid backend changes unless a typed UI field is genuinely missing.

## 0. Plan acotado aprobado para el siguiente implementer: reparse idempotente por documento

### Diagnóstico confirmado
- Azure Document Intelligence ya está entrando por el camino correcto en los últimos artefactos: `extractor=azure_document_intelligence`, raw final `succeeded`, canonical poblado y normalized limpio.
- La contaminación visible en la UI no viene del extractor: viene de `persistParsedDocument()` en `lib/documents.ts`.
- Cuando se sube/reparsea el mismo PDF, el `Document` existente se localiza por `sha256` y se actualizan sus metadatos, pero no se eliminan las `Question` antiguas que ya no aparecen en el último payload.
- El `upsert` por `documentId + fingerprint` solo reemplaza las preguntas cuyo fingerprint coincide; cualquier pregunta vieja con fingerprint distinto queda viva, con sus opciones, y la UI mezcla runs anteriores con el último parse limpio.

### Cambios mínimos esperados
1. En `persistParsedDocument()`, dentro de la misma transacción y después de resolver/actualizar/crear el `Document`, hacer que la persistencia represente **un snapshot completo del último parse** para ese `documentId`.
2. Opción recomendada para este slice: borrar todas las preguntas existentes del documento (`tx.question.deleteMany({ where: { documentId: document.id } })`) antes de crear las preguntas del nuevo payload. Las `Option` caen por cascade.
3. Cambiar el loop de preguntas de `upsert` a `create` simple después del borrado, manteniendo `fingerprint`, `sourceOrdinal`, confidence, review flags, references y options igual que ahora.
4. Mantener la operación atómica dentro de `prisma.$transaction`; no dejar un estado intermedio con documento actualizado y preguntas viejas.
5. No tocar schema/migraciones salvo que el implementer descubra una razón real; este fix debe vivir en lógica de persistencia.
6. `persistParseFailure()` puede quedarse fuera del cambio salvo que sea barato limpiar preguntas en fallo. Si se decide limpiarlas, documentarlo explícitamente porque cambia semántica: un fallo de reparse pasaría a ocultar preguntas anteriores. Recomendación para este slice: no tocarlo.

### Tests a añadir/actualizar
- Añadir un test unitario/integración de persistencia para `persistParsedDocument()` que cubra reparse del mismo `sha256`:
  - primer payload: Q1 + Q2;
  - segundo payload con mismo `sha256`: solo Q1 limpio o Q1/Q2 con contenido distinto;
  - assert: el documento final contiene exactamente las preguntas del segundo payload, sin preguntas obsoletas ni opciones antiguas.
- El test debe verificar también que las opciones antiguas no sobreviven tras el reparse.
- Preferencia: test con Prisma/SQLite aislado de test si ya hay patrón; si no lo hay, mock transaccional mínimo o fixture controlada, pero sin depender de Azure real ni de LLM real.
- Si se añade limpieza total, adaptar expectativas existentes que asumieran upsert acumulativo.

### Comandos de verificación
```bash
pnpm test
pnpm typecheck
pnpm lint
# si el entorno Python/uv está operativo y no alarga el pass:
uv --directory parser run pytest
uv --directory parser run ruff check .
```

Smoke manual recomendado después del merge, con aprobación humana para tocar la DB local:
1. Limpiar o aislar la DB local existente.
2. Reparsear el PDF afectado desde la UI Parse.
3. Confirmar que el documento muestra solo el último resultado limpio y que no aparecen Q1/Q2 duplicadas de runs anteriores.

### Política OpenRouter / LLM
- Los agentes y subagentes no deben usar OpenRouter; mantener modelo default/session `openai-codex`.
- El proyecto sí puede usar OpenRouter/LLM si Alex lo activa en `.env`.
- No tocar claves, no forzar provider, no cambiar `.env` ni `.env.example` para este fix salvo necesidad directa y aprobada.
- Los tests de este fix no deben hacer llamadas reales a Azure/OpenRouter/LLM. Cualquier smoke real queda manual y explícito.

### Manejo de DB local existente
- No borrar ni resetear la DB local automáticamente.
- Proponer a Alex una limpieza/reparse controlada del documento afectado solo después de implementar y pasar tests.
- Si se requiere limpiar datos locales, hacerlo con aprobación humana concreta y preferir backup previo o DB de test aislada.

### Handoff para implementer
- Empezar por `lib/documents.ts`, función `persistParsedDocument()`.
- Tratar el nuevo payload como snapshot completo del documento, no como merge incremental.
- Añadir el test de reparse idempotente antes o junto al cambio.
- No tocar `var/debug/` ni `..env.swp`; no commitearlos.
- Mantener `AGENTS.md` como está para el rol activo; no revertirlo en este pass.

## 1. Resumen ejecutivo
Este proyecto ya no debe evolucionar el parser textual MVP como camino principal. El siguiente paso correcto es reconstruir el pipeline de parsing alrededor de contratos explícitos: `extractor adapter -> canonical intermediate model -> segmentation/assembly -> normalization -> confidence/review -> persistence/export`.

La primera implementación seria debe usar Azure Document Intelligence como adapter inicial de extracción por su mejor sustrato de layout/OCR, pero la arquitectura debe mantenerlo intercambiable desde el día 1. El dominio, la segmentación y la normalización no pueden depender del JSON crudo de Azure.

El éxito de esta iteración consiste en dejar una ruta de implementación clara, por fases y con commits atómicos, para reemplazar el parser plano actual por un pipeline modular que produzca preguntas estructuradas con trazabilidad, confianza y cola de revisión.

## Definición de éxito
- Existe una interfaz de extractor swappable y documentada.
- Existe un canonical intermediate model como centro del pipeline.
- Azure DI está planificado como primer adapter serio, no como acoplamiento arquitectónico.
- Segmentación, ensamblado y normalización trabajan sobre el modelo canónico.
- Confidence, review y artefactos de auditoría son parte nativa del flujo.
- OCR queda como capacidad condicional y el LLM como fallback acotado, nunca como parser ciego de documento completo.
- La UI temprana de práctica/review no bloquea el reboot del parser; primero se estabiliza el backend del pipeline.

## 2. Supuestos explícitos
- El repo existente y la branch `iter/003` son la base de trabajo; no se crea proyecto nuevo.
- La base webapp + parser Python sigue siendo válida, pero el parser textual actual pasa a considerarse baseline/legacy.
- Azure Document Intelligence está permitido para el adapter inicial mientras haya crédito disponible, pero no se deben introducir dependencias del dominio a su formato crudo.
- El repositorio ya debe converger a un baseline Python con `uv`, `pyproject.toml`, `ruff` y `pre-commit`; cualquier hueco detectado por el implementer se aborda como preflight explícito.
- PDFs reales y artefactos sensibles del usuario deben mantenerse fuera de git; solo se versionan contratos, fixtures propios y resultados sintéticos/controlados.
- La review UX final es importante, pero en esta iteración queda detrás de la estabilidad del pipeline y no debe empujar frontend prematuro.

## 3. Fases numeradas

### Fase 1. Freeze del baseline y contratos del reboot
- **Objetivo:** congelar el parser actual como referencia y fijar los contratos que gobernarán la reconstrucción.
- **Tareas:**
  - [ ] Catalogar el parser textual actual como `legacy baseline` y documentar claramente qué partes quedan congeladas vs reemplazadas.
  - [ ] Confirmar o completar los contratos base en `docs/contracts` / `docs/DATA_CONTRACT.md` para:
    - extractor adapter
    - canonical intermediate document model
    - normalized question model
    - parse job / artifact metadata
  - [ ] Definir estados del pipeline y nomenclatura de artefactos para debug/auditoría.
  - [ ] Acordar ubicación de artefactos locales ignorados por git (`var/` o equivalente) y política de redacción de logs.
  - [ ] Dejar explícito que review/practice UI quedan downstream y no condicionan esta reconstrucción.
- **Dependencies:** ninguna.
- **Riesgos:**
  - Contratos demasiado vagos, generando improvisación en implementación.
  - Mezclar responsabilidades del adapter con lógica de segmentación.
- **Mitigación:**
  - Tratar contratos como fronteras obligatorias y verificables.
  - Mantener el adapter limitado a extracción + mapping inicial al modelo canónico.
- **Verification/tests:**
  - [ ] Revisión documental de contratos completos y consistentes con `PROJECT_BRIEF.md`, `TASK_CONTRACT.md` y `docs/PARSER_REBOOT_PROPOSAL.md`.
  - [ ] Confirmar que el flujo puede describirse de extremo a extremo sin depender de `PyMuPDF + regex` como núcleo.
- **Done criteria:** contratos y límites del reboot quedan explícitos; el parser legacy queda relegado a baseline/diagnóstico.
- **Commit when done:** `docs: freeze legacy parser baseline and define reboot contracts`

### Fase 2. Canonical intermediate model y parser job envelope
- **Objetivo:** establecer la representación intermedia estable sobre la que vivirán todos los extractores y etapas posteriores.
- **Tareas:**
  - [ ] Diseñar/ajustar el canonical intermediate model para documento/layout con páginas, líneas/bloques, geometría, roles, evidencias y origen del extractor.
  - [ ] Definir el `parse job envelope` con `document diagnostics`, métricas, warnings, confidence inputs y referencias a artefactos crudos.
  - [ ] Separar claramente en contrato qué pertenece a:
    - raw extractor artifact
    - canonical document model
    - normalized questions
  - [ ] Especificar cómo representar continuidad multi-page y page chrome/noise recurrente.
  - [ ] Definir campos mínimos para trazabilidad (`sourcePage`, spans, evidence fragments, extractor name/version).
- **Dependencies:** Fase 1.
- **Riesgos:**
  - Modelo canónico insuficiente para futuros extractores.
  - Modelo demasiado complejo para implementar y testear pronto.
- **Mitigación:**
  - Diseñar un modelo mínimo pero extensible; priorizar geometría, texto, orden y provenance.
  - Evitar reflejar 1:1 el JSON del proveedor.
- **Verification/tests:**
  - [ ] Fixtures/control samples que mapeen raw extractor output -> canonical model.
  - [ ] Validación de que un segundo extractor hipotético podría aterrizar en el mismo modelo sin cambiar segmentación.
- **Done criteria:** el modelo canónico cubre layout, provenance y continuidad suficiente para segmentación/assembly desacoplados.
- **Commit when done:** `docs: define canonical document model and parse job envelope`

### Fase 3. Azure Document Intelligence como adapter inicial swappable
- **Objetivo:** planificar e implementar primero un adapter serio de extracción con Azure DI sin contaminar el dominio.
- **Tareas:**
  - [ ] Definir la interfaz `ExtractorAdapter` con entrada/salida, errores, timeouts y ubicación de artefactos crudos.
  - [ ] Implementar el adapter `azure_document_intelligence` detrás de esa interfaz.
  - [ ] Persistir artefactos crudos y un mapping reproducible hacia el canonical model.
  - [ ] Incorporar `document diagnostics` básicos: disponibilidad de texto, páginas problemáticas, señales OCR, warnings del proveedor.
  - [ ] Asegurar configuración por `.env` sin secretos en repo/logs.
  - [ ] Dejar seam explícito para extractores futuros (`pymupdf`, `ocr_local`, `docling`, etc.).
- **Dependencies:** Fase 2.
- **Riesgos:**
  - Acoplar segmentación o scoring al schema de Azure.
  - Dependencia operativa excesiva del crédito/proveedor.
- **Mitigación:**
  - Forzar que toda etapa posterior reciba solo canonical model.
  - Mantener el adapter delgado y versionar bien los artefactos/mappers.
- **Verification/tests:**
  - [ ] Test/fixture del adapter con respuesta controlada de Azure DI.
  - [ ] Test de mapping Azure raw -> canonical model.
  - [ ] Smoke test con extractor configurable y evidencia de artefactos generados.
- **Done criteria:** Azure DI funciona como primer extractor serio, pero puede retirarse o sustituirse sin rediseñar el pipeline downstream.
- **Commit when done:** `feat: add azure document intelligence extractor adapter`

### Fase 4. Segmentación y assembly sobre el modelo canónico
- **Objetivo:** reconstruir la detección de preguntas como una etapa separada del extractor.
- **Tareas:**
  - [ ] Implementar segmentación de candidatos a pregunta usando orden, geometría, gaps, labels y continuidad multi-page.
  - [ ] Implementar supresión de page chrome/noise recurrente antes o durante segmentación.
  - [ ] Implementar assembly de stem, opciones, answer, explanation y references a partir de evidencias canónicas.
  - [ ] Separar explícitamente `candidate segmentation` de `question assembly` para facilitar debugging.
  - [ ] Registrar warnings cuando un candidato no cierre bien o contenga ruido sospechoso.
- **Dependencies:** Fase 3.
- **Riesgos:**
  - Volver a meter heurísticas del proveedor en esta capa.
  - No resolver bien preguntas partidas entre páginas.
- **Mitigación:**
  - Trabajar solo con primitives del canonical model.
  - Añadir fixtures con continuidad cross-page y ruido recurrente.
- **Verification/tests:**
  - [ ] Tests de segmentación sobre fixtures controlados.
  - [ ] Tests de assembly sobre casos con opciones wrapped, explanation y references.
  - [ ] Comparativa mínima contra baseline legacy para confirmar mejora material.
- **Done criteria:** la detección/ensamblado de preguntas se ejecuta independientemente del extractor raw y produce candidatos auditables.
- **Commit when done:** `feat: add canonical segmentation and question assembly pipeline`

### Fase 5. Normalización, confidence y review queue nativos
- **Objetivo:** convertir candidatos ensamblados en preguntas normalizadas con scoring y rutas claras de revisión.
- **Tareas:**
  - [ ] Definir la etapa de normalización final al modelo de pregunta persistible.
  - [ ] Implementar scoring de confianza basado en evidencia real (completitud, consistencia, contaminación, continuidad), no solo presencia de campos.
  - [ ] Clasificar salidas en estados como `parsed_high_confidence`, `parsed_needs_review` y `parse_failed`.
  - [ ] Persistir razones de confianza/warnings para revisión humana posterior.
  - [ ] Mantener la persistencia preparada para review UI futura, sin forzar aún una experiencia frontend amplia.
- **Dependencies:** Fase 4.
- **Riesgos:**
  - Confidence superficial que genere falsos positivos.
  - Intentar construir review UX antes de estabilizar scoring y datos.
- **Mitigación:**
  - Diseñar confidence como salida explicable por señales concretas.
  - Postergar UI compleja hasta que el pipeline produzca artefactos fiables.
- **Verification/tests:**
  - [ ] Tests de normalización y scoring con fixtures buenos/ambiguos/rotos.
  - [ ] Validar que items de baja confianza conservan trazabilidad suficiente para revisión.
- **Done criteria:** el pipeline produce preguntas normalizadas con confidence reasons y cola de revisión utilizable.
- **Commit when done:** `feat: add normalized question output with confidence and review states`

### Fase 6. OCR condicional y fallback LLM acotado
- **Objetivo:** cubrir el long tail sin convertir OCR/LLM en dependencia indiscriminada.
- **Tareas:**
  - [ ] Definir la política para activar OCR solo cuando los diagnostics indiquen texto insuficiente o mala calidad del text layer.
  - [ ] Diseñar e implementar un seam `ocr_adapter` condicional, intercambiable y con límites operativos claros.
  - [ ] Insertar la etapa opcional `llm_normalization` **después de candidate assembly y antes de final normalization/persistence** para limpiar/estructurar bloques ya segmentados, nunca el documento completo.
  - [ ] Mantener el LLM apagado por defecto salvo candidatos rescatables con señales claras de contaminación/ambigüedad (`answer/reference noise`, chrome residual, confidence baja pero recuperable).
  - [ ] Adoptar un schema JSON estricto y pequeño para la fase (`question_text`, `options`, `correct_answers`, `explanation`, `references`, `review_flags`) y rechazar campos desconocidos.
  - [ ] Versionar prompt + schema + flags cerrados y conservar trazabilidad del bloque de entrada y del artefacto generado.
  - [ ] Tratar `multiple questions suspected` como flag de revisión en v1, no como salida multi-record automática salvo futura evidencia fuerte en muestras reales.
  - [ ] Prohibir explícitamente parseo ciego de documento completo con LLM.
  - [ ] Documentar esta integración acotada en `docs/LLM_NORMALIZATION_PLAN.md` y mantenerla como contrato previo a cualquier implementación.
- **Dependencies:** Fase 5.
- **Riesgos:**
  - Coste/latencia se disparan por uso indiscriminado.
  - Hallucination o contaminación del output normalizado.
  - Que el LLM oculte defectos reales de segmentación si se le permite reparar demasiado.
- **Mitigación:**
  - Gating estricto por confidence y diagnostics.
  - Retry acotado, validación y derivación a review en caso de duda.
  - Mantener 1 candidato ensamblado -> 1 objeto JSON en v1 para no tapar bugs upstream.
- **Verification/tests:**
  - [ ] Casos de activación/no activación de OCR según diagnostics.
  - [ ] Casos de fallback LLM validados contra schema y con rechazo de output inválido.
  - [ ] Fixtures para bloques con question merge, answer contamination, references/noise y cleanup exitoso sin invención.
  - [ ] Validar que un output JSON válido pero sospechoso todavía pueda caer en `needs_review` por flags/confidence.
- **Done criteria:** OCR y LLM quedan integrados como extensiones controladas, con prompt/schema versionados, validación estricta y rol limitado a limpieza estructurada de candidatos ya segmentados.
- **Commit when done:** `feat: add conditional ocr path and bounded llm normalization fallback`

### Fase 7. Integración final, verificaciones y UX de revisión mínima posterior
- **Objetivo:** cerrar el reboot del parser con verificaciones reproducibles y una base suficiente para la review UX posterior.
- **Tareas:**
  - [ ] Conectar pipeline modular con persistencia/artefactos existentes y comandos de ejecución reproducibles.
  - [ ] Ejecutar lint, typecheck, tests y smoke tests end-to-end con extractor configurable.
  - [ ] Documentar runbook de ingestión, artefactos, flags de revisión y límites legales.
  - [ ] Definir el backlog inmediato para review UI mínima sobre resultados ya estabilizados.
  - [ ] Confirmar explícitamente que práctica/frontend más ambicioso queda fuera de este reboot.
- **Dependencies:** Fases 1 a 6.
- **Riesgos:**
  - Querer cerrar también la UX completa de estudio en la misma iteración.
  - Falta de evidencia reproducible de mejora frente al baseline.
- **Mitigación:**
  - Mantener el objetivo centrado en pipeline y auditoría.
  - Exigir smoke test y fixtures versionables/controlados.
- **Verification/tests:**
  - [ ] `pnpm lint`
  - [ ] `pnpm typecheck`
  - [ ] `pnpm test`
  - [ ] `uv --directory parser run pytest`
  - [ ] `uv --directory parser run ruff check .`
  - [ ] `uv --directory parser run ruff format --check .`
  - [ ] `uv --directory parser run pre-commit run --all-files`
  - [ ] Smoke test de ingestión con extractor configurable y generación de artefactos.
- **Done criteria:** el reboot deja un pipeline modular verificable, trazable y listo para human gate antes de expandir review UX.
- **Commit when done:** `docs: finalize modular parser reboot handoff and verification gates`

## 4. Riesgos transversales
- **Técnicos:** diseñar un canonical model demasiado pobre o demasiado acoplado al proveedor; dificultad en continuidad multi-page; ruido recurrente de page chrome; scoring de confianza insuficiente.
- **Operativos:** crédito/disponibilidad de Azure DI; variabilidad de PDFs reales; ausencia de fixtures privados suficientes para validar cobertura.
- **Datos/legal:** fuga de contenido sensible o de terceros en logs/artefactos; versionado accidental de PDFs reales; uso de cloud sin separación clara de datos.
- **Arquitectura:** introducir frontend/review/practice antes de estabilizar el backend modular; reabrir el camino legacy de regex sobre texto plano.
- **Mitigaciones globales:**
  - Forzar contratos y boundaries por fases.
  - Mantener artefactos locales fuera de git y con política de redacción.
  - Exigir comparativas y smoke tests sobre extractor configurable.
  - Mantener Azure como adapter, no como dominio.
  - Tratar OCR y LLM como extensiones activadas por signals, nunca por defecto ciego.

## 5. Decision log (human gate)
- **Decisión pendiente:** confirmar Azure Document Intelligence como primer adapter de implementación real.
  - **Recomendación:** sí.
  - **Trade-offs:** acelera muchísimo el sustrato de extracción/layout, pero introduce coste y dependencia operativa; la arquitectura propuesta ya mitiga el lock-in al encapsularlo como adapter.
- **Decisión pendiente:** nivel de inversión inmediata en OCR local dentro de esta iteración.
  - **Recomendación:** dejar OCR como fase posterior y condicional, no como requisito para el primer corte del reboot.
  - **Trade-offs:** reduce complejidad y tiempo-to-value, pero algunos PDFs escaneados seguirán yendo a `needs_review` o a backlog temprano.
- **Decisión pendiente:** habilitar fallback LLM en esta misma iteración o diferirlo tras estabilizar segmentación determinista.
  - **Recomendación:** sí al seam y al contrato ahora; no a la invocación real hasta fijar prompt/schema/gating y medir samples reales. Integrarlo como `llm_normalization` acotado sobre bloques ya segmentados, no como parser general.
  - **Trade-offs:** adelantar la llamada real puede acelerar rescate de casos ambiguos, pero también puede ocultar defectos estructurales si entra demasiado pronto o si se le permite reparar bloques mezclados en exceso.
- **Decisión pendiente:** alcance de la review UX dentro del reboot.
  - **Recomendación:** limitarse a soporte de datos/estados/artefactos para review y dejar la UI más rica para un siguiente paso controlado.
  - **Trade-offs:** reduce valor visible inmediato, pero evita quemar tiempo de frontend sobre datos todavía inestables.
- **Decisión pendiente:** política de benchmark frente al parser legacy.
  - **Recomendación:** mantener comparativa mínima solo para evidenciar mejora material y luego tratar el parser legacy como baseline congelado, no como rama viva.
  - **Trade-offs:** añade un poco de trabajo de medición, pero evita discusiones subjetivas sobre si el reboot mejora de verdad.

## 6. Execution order summary
1. Congelar el parser textual actual como baseline y cerrar contratos del reboot.
2. Definir/ajustar el canonical intermediate model y el parse job envelope.
3. Implementar `ExtractorAdapter` y aterrizar Azure DI al modelo canónico.
4. Construir segmentación y assembly exclusivamente sobre el modelo canónico.
5. Añadir normalización final, confidence reasons y review queue.
6. Incorporar OCR condicional y `llm_normalization` acotado solo detrás de signals claros, con schema/prompt versionados y salida JSON estricta.
   - Siguiente slice planificado: conectar proveedor real OpenRouter detrás del seam existente, mover carga de configuración a **Pydantic Settings** desde `.env` / `.env.example`, validar el JSON estrictamente contra el schema versionado y persistir artifacts request/response redactados según `docs/OPENROUTER_PROVIDER_PLAN.md`.
7. Ejecutar verificaciones reproducibles, documentar runbook y preparar el human gate antes de cualquier expansión fuerte de UI.