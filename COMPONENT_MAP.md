# COMPONENT_MAP.md — Minimal quiz/review component inventory

No external UI framework. Keep React components small, accessible, and tokenized with global CSS.

## Existing shared components to keep

### `AppShell`
- Shared header/nav for `Documents` and `Practice`.
- Keep active nav accessible.

### `PageHeader`
- Use on all routes.
- On document detail, keep compact: title, metadata, and question count.

### `SectionCard`
- Use sparingly.
- Avoid stacking many cards on `/documents/[id]`.
- Parser warnings should usually be inside a collapsed disclosure, not a large card.

### `StatusBadge` / `WarningChip`
- Keep for compact metadata.
- Use fewer chips: only show chips that help the learner choose what to answer/review.

### `Callout`
- Keep for upload errors, parse failed documents, and true empty/error states.
- Do not use warning callouts as the main visual pattern on document detail.

### `EmptyState`
- Keep for no documents, no questions, no filtered results.

### `DocumentCard`
- Prioritize title, status, question count, updated date, and `Review questions`.
- Low-confidence/review metadata should be secondary.

## Components to replace or split

### Current `QuestionCard`
The existing implementation reveals correct answer, final answer, explanation, and references immediately. That is no longer the desired document-detail behavior.

Keep it only if useful for `/practice` preview, or refactor it into display-only preview plus interactive review components.

## New primary component

### `QuestionReviewList` (client component)
- Used by: `/documents/[id]`.
- Props: `questions`.
- Owns local answer state and active filter.
- No DB writes.
- Derived state:
  - `answeredCount`
  - `correctCount`
  - `incorrectCount`
  - `unansweredQuestions`
  - `incorrectQuestions`
  - `needsReviewQuestions`
- Renders:
  - `QuestionProgressBar`
  - `QuestionFilterBar`
  - `QuestionReviewCard[]`
  - filtered empty state

### `QuestionProgressBar`
- Compact row, not a metric-card grid.
- Shows:
  - `{answered}/{total} answered`
  - `{correct}/{answered} correct` once at least one answer exists
  - `Reset answers` button
- Reset clears local answer state and collapses details if details state is stored globally.

### `QuestionFilterBar`
- Options:
  - `All`
  - `Unanswered`
  - `Incorrect`
  - `Needs review`
- Implementation: buttons with `aria-pressed`, or links with `aria-current` if URL-backed. Local state buttons are enough.
- Mobile: horizontal scroll or wrapping pills.

### `QuestionReviewCard`
- Client component.
- Props: `question`, `selectedOptionId`, `onSelect(optionId)`.
- Optional internal state: `detailsOpen`.

#### Pre-answer render
- Metadata row:
  - `Q{sourceOrdinal}`
  - optional `Page {sourcePage}`
  - optional topic
  - at most one/two subtle warning chips (`Needs review`, `Low confidence`, `Missing parser data`)
- Question stem with readable line-height.
- `AnswerOptionList` in neutral state.
- No correct marker.
- No answer/explanation/reference panels.

#### Post-answer render
- `AnswerOptionList` shows:
  - selected correct option: success + `Correct`
  - selected incorrect option: error + `Your answer`
  - actual correct option: success + `Correct answer`
- Result text with `aria-live="polite"`:
  - `Correct.`
  - `Incorrect. Correct answer: {label}.`
  - `Correct answer missing in parser output.`
- `QuestionDetailsDisclosure` available below options.

#### Missing/broken data
- If no options: render subtle warning and details disclosure immediately.
- If no correct option: allow answer, then show missing-correct warning; do not fake correctness.

### `AnswerOptionList`
- Props: `options`, `selectedOptionId`, `correctOptionId`, `answered`, `onSelect`.
- Use buttons or a fieldset/radio structure.
- Required states:
  - neutral
  - hover/focus
  - selected-correct
  - selected-incorrect
  - correct-after-incorrect
  - disabled/locked or answered
- Accessibility:
  - keyboard activatable
  - visible focus
  - labels not color-only

### `QuestionDetailsDisclosure`
- Render after answering, or immediately for no-option broken questions.
- Native `<details>`/`<summary>` is acceptable.
- Closed by default.
- Sections:
  - `Explanation`
  - `References`
- Fallback copy:
  - `Explanation missing`
  - `References missing`

### `DocumentParserNotesDisclosure`
- Used on `/documents/[id]` when `document.notes` exists.
- Closed by default unless `status === parse_failed`.
- Summary: `Parser notes`.
- Replaces prominent document warning cards for non-fatal warnings.

## Helper functions recommended

UI-only helpers; do not change parser/business logic:
- `getCorrectOption(question)`
- `isSelectedCorrect(question, selectedOptionId)`
- `getQuestionReviewChips(question)`
- `getQuestionFilterState(question, selectedOptionId)`
- `formatQuestionResult(question, selectedOptionId)`

## Explicit non-components for this slice

Do not build:
- Modal system
- Toast system
- Charting
- Full exam simulator
- Persistent attempt history
- New route/sidebar
- External UI library
