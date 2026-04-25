# UI_SPEC.md — Minimal quiz/review UI handoff

## 1. Product framing

### Primary user
A learner preparing for Azure certification exams from parsed PDF material.

### Current correction from Alex feedback
The last UI is too noisy: too many quality cards, warning boxes, and visible answer/explanation/reference panels. The next pass should feel like a study/review tool, not a parser audit screen.

### Design principle
**Answer first, inspect later.** The document detail page should center on doing questions. Parser quality remains available, but mostly compressed into small chips, filters, and collapsible warnings.

## 2. Information architecture

Keep the existing shell and routes:
- `/` — document upload/inventory.
- `/documents/[id]` — focused quiz/review surface for one document.
- `/practice` — honest practice hub/preview.

No sidebar, no new route, no UI framework.

## 3. Route: `/` — Documents dashboard

Keep the current professional dashboard direction, but reduce warning prominence:
- Main metrics may remain, but keep them compact.
- Document cards should prioritize: title, status, question count, updated date, CTA.
- Low-confidence/review counts can be small secondary chips, not visual alarms.
- Upload pending/success/error states remain as implemented.

Recommended copy:
- Primary CTA: `Parse PDF`
- Document CTA: `Review questions`

## 4. Route: `/documents/[id]` — Focused quiz/review

### User goal
Work through parsed questions like a quiz, without seeing the correct answer before choosing.

### Header hierarchy
Keep the header calm and minimal:
1. Back link: `← Documents`
2. Title + file name/exam code/status.
3. Primary summary: **`{questions.length} questions`**. This is enough as the main document summary.
4. Optional compact progress once interaction exists: `{answered}/{total} answered` and `{correct}/{answered} correct`.

Do **not** lead with a large quality/readiness panel. If document-level parser warnings exist, show one collapsed disclosure:
- Summary: `Parser notes`
- Closed by default unless `status === parse_failed`.
- Inside: `document.notes` split into readable lines.

### Minimal filter/action bar
A single compact sticky-ish section above questions is enough:
- Progress text: `{answered} of {total} answered`
- Filters: `All`, `Unanswered`, `Incorrect`, `Needs review`
- Button: `Reset answers`
- Optional small chips: `Low confidence`, `Missing answer`, `Missing refs` only when counts are non-zero.

No big metric cards on this page.

## 5. `QuestionReviewCard` interaction spec

Replace the current always-revealing `QuestionCard` behavior on document detail with an interactive client component: `QuestionReviewCard`.

### Data input
Use already-loaded server data; no backend/API change required.

Required fields:
- `question.id`
- `sourceOrdinal`
- `sourcePage`
- `topic` optional
- `questionText`
- `options[]` with `label`, `text`, `isCorrect`, `displayOrder`
- `finalAnswer`
- `explanation`
- `referencesRaw` / `references`
- `parseConfidence`, `needsReview`, `reviewStatus`

### Pre-answer state
Before the learner selects an option:
- Show question number and question text.
- Show all answer options as neutral buttons/radio-style rows.
- Do **not** indicate which option is correct.
- Do **not** show final answer, explanation, or references.
- Keep metadata minimal: `Q{n}`, optional `Page {x}`, optional topic, and at most one subtle `Needs review`/`Low confidence` chip.

Option copy/labels:
- Each option row starts with `A.`, `B.`, etc.
- Option row is a real `<button>` or part of a `<fieldset>` radio group.
- Screen-reader label can be `Choose option A`.

### Selection behavior
On selecting an option:
- Lock the selected answer for that question until reset.
- If selected option is correct:
  - Selected row becomes success/green.
  - Text indicator: `Correct`.
- If selected option is incorrect:
  - Selected row becomes error/red.
  - Text indicator: `Your answer` or `Incorrect`.
  - Correct option row becomes success/green.
  - Correct row text indicator: `Correct answer`.
- Do not rely on color only; include text labels and/or icons with accessible text.

### Post-answer details disclosure
After answering, show a collapsed disclosure below the options:
- Summary/button text when closed: `Show explanation and references`
- When open: `Hide explanation and references`
- Content sections:
  - `Explanation` — show `question.explanation`; fallback `Explanation missing`.
  - `References` — show `referencesRaw` or parsed references; fallback `References missing`.
  - Optional `Detected answer` only if useful for parser debugging, but avoid it by default because the colored option already communicates the answer.

The disclosure should not appear before answering, except for broken questions with no options.

### Missing/broken question behavior
If `options.length === 0`:
- Show a subtle warning: `Options missing — this question needs manual review.`
- Show explanation/references disclosure immediately, because there is nothing to answer.

If there is no correct option in data:
- Let the learner select, then show a warning state: `Correct answer missing in parser output.`
- Keep selected option marked as `Your answer`; do not fake correctness.
- Make details disclosure available.

### Reset behavior
`Reset answers` clears all local selected answers and collapses details. It does not mutate DB.

### Persistence
MVP: local component/page state only. Do not add DB persistence or session history in this slice.

## 6. Accessibility requirements for quiz cards

- Prefer semantic buttons inside a labelled question group, or radio inputs if easier.
- Keyboard users must be able to tab to each option and activate with Enter/Space.
- Focus ring must remain visible on option rows and disclosure controls.
- Announce result after selection with `aria-live="polite"`, e.g. `Correct` / `Incorrect. Correct answer is B.`
- Do not disable option buttons after selection if that prevents focus inspection; instead ignore further clicks or provide a clear `Answered` state. If allowing change is simpler, explicitly label it as changing the answer and recompute state.
- Touch targets should be at least 44px high.

## 7. Responsive behavior

Mobile:
- Header stacks.
- Progress/filter bar wraps or horizontally scrolls as pills.
- Option rows are full width.
- Details disclosure is full width below options.

Desktop:
- Keep question cards single-column with readable width. Do not split stem/options/details into cramped columns.
- The filter/action bar may align progress left and filters/actions right.

## 8. Small recommended improvements

Implement only if low-risk in the next pass:
1. Progress: `{answered}/{total}` plus score after at least one answer.
2. Filters: `Unanswered`, `Incorrect`, `Needs review`.
3. Local reset button with confirmation only if many answers exist; otherwise simple reset is fine.
4. Collapsed document warning (`Parser notes`) instead of prominent warning cards.
5. Minimal confidence/review chips, count-based and subtle.
6. Optional `Review incorrect only` empty state: `No incorrect answers yet.`

Avoid for now:
- Full exam simulator.
- Timers.
- DB attempt persistence.
- Charts.
- Large quality/readiness cards on document detail.

## 9. `/practice` route

Keep it honest and simple:
- Do not create practice sessions on page load.
- It can remain a preview hub.
- Align copy with the quiz/review direction: `Start practice — coming next` can stay disabled until a deliberate POST/server action exists.

## 10. Implementation handoff for `frontend.react-next`

Target files likely affected:
- `components/ui.tsx` or new `components/question-review-card.tsx`
- `app/documents/[id]/page.tsx`
- `app/globals.css`
- optionally small helper module for question correctness/progress state

Recommended approach:
1. Keep server data loading in `/documents/[id]/page.tsx`.
2. Add a small client island for the interactive question list/cards.
3. Keep answer state local in that client island: `{ [questionId]: optionId }`.
4. Derive `answered`, `correct`, `incorrect`, and filters from local state.
5. Replace always-visible final answer/explanation/references with the post-answer disclosure.
6. Remove or collapse large quality panels/warning cards on document detail.
7. Keep all parser/provider/DB/env/debug files untouched.

## 11. Acceptance criteria

- Document detail page no longer feels dominated by quality cards/warnings.
- The main document summary is the number of questions.
- Options do not reveal correctness before answering.
- After answering, correct/incorrect states are visible with text and color.
- Explanation/references are hidden behind a disclosure and available after answering.
- Progress and filters help study without adding clutter.
- Responsive and keyboard interaction work.
- No backend/parser/provider/config/DB changes.

## 12. Verification

For this documentation-only architect pass:

```bash
git diff --check
```

For the next implementation pass:

```bash
COREPACK_HOME=/home/node/.cache/corepack pnpm test
COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck
COREPACK_HOME=/home/node/.cache/corepack pnpm build
COREPACK_HOME=/home/node/.cache/corepack pnpm lint
```

Report the known lint blocker honestly if `eslint-plugin-react-hooks` is still missing.
