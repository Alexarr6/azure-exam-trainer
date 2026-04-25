# COMPONENT_MAP.md — MVP UI component inventory

No external UI framework for this slice. Use React components plus global CSS/design tokens.

## Shared layout

### `AppShell`
- Used by: `app/layout.tsx`
- Responsibilities: app header, top nav, main container.
- States: active nav, normal nav, focus/hover.
- Rules:
  - Use semantic `header`, `nav`, `main`.
  - Keep nav stable: `Documents`, `Practice`.

### `PageHeader`
- Used by: all routes.
- Props: `title`, `description`, optional `eyebrow`, optional `actions`, optional `meta`.
- States: default, with actions, compact.

### `SectionCard`
- Used by: dashboards, forms, panels.
- Variants: `default`, `subtle`, `warning`, `error`, `success`.
- Rules: do not nest heavy shadows; use border for nested cards.

## Status and feedback

### `StatusBadge`
- Data: `Document.status`, `Question.reviewStatus`, derived states.
- Variants:
  - `neutral`: uploaded/custom
  - `success`: parsed/approved/practice_ready
  - `warning`: needs_review
  - `error`: parse_failed
  - `info`: metadata/info
- States: default, compact.
- Accessibility: label text required; color is supplemental.

### `ConfidenceBadge`
- Data: `Question.parseConfidence`.
- Variants:
  - high: `>= 0.8`, label `High confidence`
  - medium: `0.6–0.79`, label `Review recommended`
  - low: `< 0.6`, label `Low confidence`
- Shows numeric percent/decimal plus label.

### `WarningChip`
- Data: derived warnings.
- Variants: `warning`, `error`, `info`.
- Examples: `Missing answer`, `Missing references`, `Low confidence`.

### `Callout`
- Variants: `info`, `success`, `warning`, `error`.
- Props: `title`, `children`, optional `actions`.
- Used for: upload success/error, document notes, readiness warnings.
- Dynamic client-side error callouts may use `role="alert"`.

### `EmptyState`
- Props: `title`, `body`, optional `action`.
- Used for: no documents, no questions, no practice-ready docs.
- Rule: every empty state must tell the user what to do next.

## Data display

### `MetricCard`
- Props: `label`, `value`, optional `hint`, optional `variant`.
- Used on `/` and document/practice readiness panels.
- States: neutral, good, warning, error.

### `DocumentCard`
- Data: `Document` with question counts.
- Shows: title, fileName, examCode, status, detectedCount, lowConfidenceCount, updatedAt, CTA.
- States: normal, needs review, parse failed, focus/hover.
- Rule: entire card may link to detail, but nested CTA must not create invalid interactive nesting. Prefer one card link or separate button-style link.

### `DocumentSummary`
- Used by: `/documents/[id]`.
- Shows: title, file name, exam code, status, page count, detected count, low confidence, parser version, updated date, practice link.

### `QualityPanel`
- Used by: `/documents/[id]`, `/practice`.
- Shows derived readiness metrics and document notes.
- States: ready, review recommended, blocked/parse failed.

### `QuestionFilterBar`
- Used by: `/documents/[id]` if implemented in-slice.
- Filter options: all, needs review, low confidence, missing answer, missing references.
- State: selected filter.
- Accessibility: buttons with `aria-pressed` or links with `aria-current`.

### `QuestionCard`
- Data: `Question` + options.
- Shows:
  - metadata row (`Q#`, page, confidence, review status, warnings)
  - readable question stem
  - `OptionList`
  - answer/explanation/references panels
- States: normal, needs review, low confidence, missing data.
- Rule: long question text should be readable; do not compress into tiny cards.

### `OptionList`
- Data: `Option[]`.
- Variants: `review` and `preview`.
- Shows correct answer marker in review variant.
- Empty state: `Options missing — review before practice`.
- Accessibility: use list semantics.

## Forms and controls

### `UploadForm` / `IngestPanel`
- Existing component to redesign, still client-side.
- Fields: `examCode`, `file`.
- States:
  - idle
  - pending (submit disabled)
  - success (document link)
  - error (retry + readable message)
- Rule: do not allow duplicate submit while pending.

### `DocumentSelector`
- Used by: `/practice`.
- Data: documents.
- Control: labeled native `select` plus submit button is enough.
- States: empty, selected, focus, disabled when no docs.

### `Button` / link-button styles
- Variants: `primary`, `secondary`, `ghost`, `danger` (danger likely unused).
- States: default, hover, active, focus, disabled, loading where applicable.
- Rule: links navigate; buttons mutate/submit. Do not use buttons for navigation unless necessary.

## Derived helper functions recommended

Place small pure helpers near UI components or in a UI utility module if desired:
- `getDocumentStatusVariant(status)`
- `getConfidenceBand(parseConfidence)`
- `getQuestionWarnings(question)`
- `isQuestionReviewNeeded(question)`
- `formatDate(date)`

These helpers are UI-only and should not change parser/business logic.

## Explicit non-components for this slice

Do not build:
- Modal system
- Toast system
- Data table framework
- Complex charting
- Full practice engine components
- Sidebar/navigation drawer
