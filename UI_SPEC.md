# UI_SPEC.md — MVP-professional UI handoff

## 1. Product framing

### Primary user
A learner preparing for Azure certification exams from their own PDF study/exam material.

### Jobs to be done
1. Upload a PDF and understand whether parsing succeeded.
2. Review parsed questions quickly, especially low-confidence or incomplete items.
3. Decide whether a document is ready enough for practice.
4. Start from a credible practice hub without pretending the full exam engine exists yet.

### Design principle
Make parser quality visible. The UI should feel like a small product, not a raw debug harness, but it must stay honest about incomplete data.

## 2. Information architecture and navigation

### Global shell
Use one app-level shell across all routes.

Top-level destinations:
- `Documents` → `/` (upload + inventory)
- `Practice` → `/practice`

Optional future destination, not required in this slice:
- `Review` → filtered review queue if/when a dedicated route exists.

### Shell structure
- `header` landmark with product name and nav.
- Product name links to `/`.
- Active nav state is visible by text/shape, not color only.
- `main` landmark contains page content with consistent max width and section spacing.

### Route hierarchy
- `/` is the document dashboard and ingest entry point.
- `/documents/[id]` is the document review/readiness detail.
- `/practice` is the training hub/preview.

No sidebar for this MVP. Top nav is enough; sidebar would be fake complexity.

## 3. Shared page structure

Every route should use:
1. Page header: title, concise description, primary action when relevant.
2. Status/summary band when data exists.
3. Main content card/list.
4. Explicit empty/loading/error/review states.

Use reusable components from `COMPONENT_MAP.md`; avoid scattered inline styles.

## 4. Route: `/` — Documents dashboard and ingest

### User goal
Upload a local PDF, see parse result, and jump to review questions.

### Primary action
`Parse PDF` in the ingest panel.

### Secondary action
Open an existing document to review parsed questions.

### Layout
Mobile-first stacked dashboard:
1. Hero/page header.
2. Metrics row.
3. Guided ingest panel.
4. Recent documents list.

Desktop:
- Header full width.
- Metrics in 3–4 columns.
- Ingest panel above document list, or two-column only if content remains readable. Prefer simple stacked layout for this slice.

### Page header copy
Title: `Azure Exam PDF Trainer`
Description: `Parse local study PDFs into reviewable questions, then practice from the cleanest results.`

### Metrics
Compute from `listDocuments()` result, no backend change required:
- Total documents: `documents.length`
- Parsed questions: sum `document.detectedCount` or `questions.length` if included
- Needs review: sum `document.lowConfidenceCount` plus documents with `status === needs_review`
- Latest parse: most recent document status/date

If zero documents, show metrics as zero/empty with muted styling.

### Ingest panel
Replace the generic upload card with a guided workflow:
- Step line: `Upload → Parse → Review → Practice`
- Visible labels:
  - `Exam code` with hint `Optional, e.g. AZ-104`
  - `PDF file` with accepted file type help
- Primary button: `Parse PDF`
- Disabled state while request is pending.
- Pending copy: `Uploading and parsing. This can take a moment for long PDFs.`
- Success panel:
  - `Parsed “{title}”.`
  - CTA link/button: `Review questions`
  - Secondary text: `{questionCount if available} questions detected` only if returned by API; otherwise omit.
- Error panel:
  - Title: `Parse failed`
  - Explain impact: `The document was saved, but questions could not be extracted.` only if true; otherwise `The upload or parse request failed.`
  - Show raw error text in a readable `<pre>` or wrapped block.
  - CTA: `Try again`

Implementation note: current upload response only returns `{ documentId, title }`. That is enough for the success CTA. If implementer wants success metrics without reload, optional backend response fields could be `status`, `detectedCount`, `lowConfidenceCount`; do not block the UI pass on this.

### Recent documents list
Use cards or a compact list, not a table for MVP.

Each document card shows:
- Title
- File name
- Exam code if present
- Status badge
- Question count
- Low-confidence/review count
- Updated date
- Primary CTA: `Review questions`

Card status rules:
- `parsed` / `practice_ready` / `approved`: positive/ready styling.
- `needs_review`: warning styling.
- `parse_failed`: error styling.
- `uploaded`: neutral/pending styling.

### Empty state
If no documents:
- Title: `No PDFs parsed yet`
- Body: `Upload a study or exam PDF to extract questions for review.`
- CTA should point attention to the upload form, not navigate away.

### Loading/error states
`/` is server-rendered; route-level loading is optional unless `loading.tsx` is added. The upload form must handle pending/error/success locally.

## 5. Route: `/documents/[id]` — Document review

### User goal
Understand document parse quality and review questions efficiently.

### Primary action
Review priority questions. CTA text in header: `Open practice hub` only when there are questions; otherwise hide/disable and explain why.

### Secondary actions
- Return to `Documents`
- Filter question list

### Layout
1. Breadcrumb/back link: `Documents / {title}` or simple `← Documents`.
2. Document summary header.
3. Quality/readiness panel.
4. Filter bar.
5. Question list.

### Document summary header
Show:
- Title
- File name
- Exam code if present
- Status badge
- Pages: `pageCount ?? n/a`
- Detected questions: `detectedCount` and/or `questions.length`
- Low-confidence: `lowConfidenceCount`
- Parser version: `parserVersion ?? n/a`
- Updated date
- CTA: `Open practice hub` linking to `/practice?documentId={id}`

If `status` is `parse_failed`, prioritize an error callout with `document.notes`.

### Quality/readiness panel
Purpose: within 5 seconds, show whether the document needs human review.

Visible metrics:
- High-confidence questions: `questions.filter(q => q.parseConfidence >= 0.8 && !q.needsReview).length`
- Review-needed questions: derived count below
- Missing answers count
- Missing references count
- Missing explanations count

Review-needed definition for UI:
A question needs review if any are true:
- `question.needsReview === true`
- `question.reviewStatus !== 'approved'`
- `question.parseConfidence < 0.8`
- missing `finalAnswer`
- no options
- missing `explanation`
- missing references (`referencesRaw` empty/null and parsed JSON empty/null)

Do not rely only on `lowConfidenceCount`; it is useful but incomplete for missing-data review.

### Warnings/reasons
Current persisted data has:
- Document-level `notes` (joined warnings)
- Question fields: `parseConfidence`, `needsReview`, `reviewStatus`, missing field signals
- Not persisted: `confidenceReasons` from payload

Display strategy:
- Document warnings: split `document.notes` by newline and render in a warning callout.
- Question warnings: derive from fields and display compact chips/rows:
  - `Low confidence`
  - `Needs review`
  - `Missing answer`
  - `Missing options`
  - `Missing explanation`
  - `Missing references`

Optional implementation note: persisting `confidenceReasons` would improve specificity, but it is not required for this UI slice and should not be implemented by the frontend constructor unless explicitly approved.

### Filters
In-slice if lightweight:
- `All`
- `Needs review`
- `Low confidence`
- `Missing answer`
- `Missing references`

Recommended implementation: client-side filter island around already-loaded questions. No DB/API change needed.

If time is tight, implement only visual filter spec as follow-up, but the data mapping is straightforward enough to include in this slice.

### Question card design
Each question card uses two-level hierarchy:
1. Metadata row:
   - `Q{sourceOrdinal}`
   - Page: `sourcePage ?? n/a`
   - Confidence badge/meter
   - Review status badge
   - Warning chips
2. Content body:
   - Question text with generous line-height and max readable width.
   - Options grouped in clear blocks.
   - Correct option indicated by badge/text `Correct answer`, not only ✅ or green.
   - Final answer panel.
   - Explanation panel.
   - References panel.

Long content rules:
- Do not clamp question stems by default.
- Use `white-space: pre-wrap` only where source formatting needs preserving.
- Keep line length readable (`max-width` around 72–82ch for prose sections).

Missing field copy:
- `Answer missing — review before practice`
- `Explanation missing`
- `References missing`
- Avoid bland `Not detected` except as secondary detail.

### Empty states
If document exists but has zero questions:
- Title: `No questions detected`
- Body: `The parser completed without extracting questions. Review document warnings or reparse with a cleaner PDF.`
- Show `document.notes` if available.
- CTA: `Back to documents`

### Responsive behavior
Mobile:
- Summary metrics stack.
- Metadata chips wrap.
- Options occupy full width.
- Filter bar becomes horizontally scrollable pill row if needed.

Tablet/desktop:
- Summary metrics can use grid.
- Quality panel can sit above list in 2–4 metric cards.
- Do not use a two-column question layout; long exam questions need width.

## 6. Route: `/practice` — Training hub / preview

### User goal
Choose a parsed document and preview practice readiness.

### Critical honesty rule
Do not fake a completed practice engine. If only preview exists, label it as preview and make any unavailable action clearly disabled or framed as next step.

### Important implementation warning
Current `app/practice/page.tsx` calls `createPracticeSession()` during page render, which writes a `PracticeSession` on GET. For the UI pass, avoid creating sessions just to preview. The constructor should either:
- render a preview from document questions without calling `createPracticeSession()`, or
- leave a documented implementation note and keep the CTA disabled until a proper POST/server action exists.

Preferred MVP behavior: no DB writes on page load.

### Layout
1. Page header: `Practice hub`
2. Document selector card
3. Readiness panel for selected document
4. Session preview list/cards
5. Start practice CTA state

### Document selector
Use a labeled select or card list:
- Label: `Choose document`
- Each option text: `{title} — {detectedCount} questions — {status}`
- Submit button: `Load preview`

### Readiness panel
For selected document:
- Questions available
- Review-needed / low-confidence count
- Missing answer count
- Status

Rules:
- If no document: empty state.
- If selected status is `parse_failed` or zero questions: error/empty panel, no start CTA.
- If review issues exist: warning panel `Practice is available as preview, but review these items first.`
- If clean enough: positive panel `Ready for practice preview.`

### Session preview
Show compact cards for up to 20 questions:
- `Q{sourceOrdinal}`
- Truncated/summary question text (2–4 lines is okay here)
- Option count
- Confidence badge
- Warning chips

### CTA
If actual practice flow remains incomplete:
- Primary button disabled: `Start practice — coming next`
- Secondary link: `Review selected document`

If implementer wires an existing safe start action later, it must be a deliberate POST/server action, not a render side effect.

### Empty state
If no documents exist:
- Title: `No practice-ready documents`
- Body: `Parse a PDF first, then review low-confidence questions before practicing.`
- CTA: `Upload a PDF`

## 7. State matrix

| State | Where | Required UI |
| --- | --- | --- |
| Empty documents | `/`, `/practice` | Guidance + upload CTA/context |
| Empty questions | `/documents/[id]`, `/practice` | Clear no-questions explanation + review/reparse guidance |
| Upload pending | Upload form | Disabled submit + pending copy/spinner text |
| Upload success | Upload form | Success callout + direct document link |
| Upload error | Upload form | Error callout + readable message + retry path |
| Parse failed document | Document cards/detail | Error badge/callout + notes |
| Needs review | Cards/detail/questions/practice | Warning badge/chips + reason text |
| Low confidence | Questions/metrics | Confidence badge + not color-only label |
| Missing data | Question cards/practice preview | Explicit warning chip and panel text |
| Loading route | Optional | Skeletons preserving layout if added |

## 8. Visual rules for confidence/review/warnings

### Confidence bands
- High: `>= 0.8` → `High confidence`, success/neutral-positive styling.
- Medium: `>= 0.6 && < 0.8` → `Review recommended`, warning styling.
- Low: `< 0.6` → `Low confidence`, error/warning styling.

Always show numeric confidence as percent or decimal with label, e.g. `Confidence 72%`.

### Review status
- `approved`: success badge `Approved`
- `needs_review` or `needsReview`: warning badge `Needs review`
- other/custom: neutral badge with raw value prettified

### Warnings
Warnings must include text labels. Color can reinforce severity but cannot be the only signal.

## 9. Accessibility requirements

- Use semantic `header`, `nav`, `main`, `section`, `form`, `label`, `button`, `ul/li` where appropriate.
- Forms need visible labels and optional help text.
- File input remains native.
- Disabled buttons must explain why when the reason is not obvious.
- Focus state must be visible on links, buttons, inputs, selects, filter pills.
- Active nav/filter state must include `aria-current` or `aria-pressed` where appropriate.
- Error callouts should use `role="alert"` only for dynamic client-side errors; static server-rendered errors do not need aggressive ARIA.
- Do not use emoji as the sole meaning indicator.
- Maintain contrast for text and badges.
- Touch targets should be at least 44px high where practical.

## 10. Data mapping from current models

### Document (`prisma.schema`)
- `id` → links, selected document
- `title` → titles/cards/select labels
- `examCode` → metadata chip
- `fileName` → subtitle
- `status` → `StatusBadge`
- `parserVersion` → document summary metadata
- `pageCount` → document summary
- `detectedCount` → metrics/cards
- `lowConfidenceCount` → metrics/cards/readiness warning
- `notes` → document warning callout
- `createdAt`, `updatedAt` → recency metadata
- `questions` → detail/practice preview

### Question
- `id` → render key, future attempt target
- `sourcePage` → metadata
- `sourceOrdinal` → question number
- `questionText` → question body/preview
- `explanation` → explanation panel + missing warning
- `finalAnswer` → answer panel + missing warning
- `referencesRaw` / `references` → references panel + missing warning
- `parseConfidence` → confidence badge/meter/filter
- `needsReview` → review badge/filter
- `reviewStatus` → review badge/readiness logic
- `topic` → optional metadata chip if present
- `options` → option list

### Option
- `label` → option prefix
- `text` → option content
- `isCorrect` → correct-answer marker
- `displayOrder` → ordering

## 11. Out of scope

- Parser, extractor, Azure/OpenRouter/provider changes.
- `.env`, credentials, parser config, DB reset/cleanup, `var/debug/` changes.
- New UI framework.
- Full exam simulator, scoring workflow, history dashboard, spaced repetition.
- Persisting `confidenceReasons` unless separately approved.
- Dedicated review route unless explicitly added in a later slice.

## 12. Acceptance criteria

1. App has coherent shell/nav across `/`, `/documents/[id]`, and `/practice`.
2. `/` communicates inventory, parse quality, upload workflow, pending/success/error states, and direct next action.
3. Document cards show status, question count, low-confidence/review signal, and review CTA.
4. `/documents/[id]` makes long questions readable and review priorities obvious within 5 seconds.
5. Confidence, review, missing-answer/options/explanation/reference signals are visible without debug artifacts.
6. `/practice` is an honest training hub/preview and does not create sessions on page load if avoidable.
7. UI is responsive from mobile to desktop without horizontal overflow.
8. Basic accessibility requirements are met: semantics, labels, visible focus, keyboard reachable controls, non-color-only states.
9. No backend/parser/provider/secrets/debug files changed except optional, documented read-only data exposure if absolutely necessary.
10. Verification results are reported honestly, including known lint blocker if it persists.

## 13. Verification checklist for `frontend.react-next`

Run when implementation is complete:

```bash
COREPACK_HOME=/home/node/.cache/corepack pnpm test
COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck
COREPACK_HOME=/home/node/.cache/corepack pnpm build
COREPACK_HOME=/home/node/.cache/corepack pnpm lint
```

Manual checks:
- Mobile width around 360px: no horizontal scroll, upload form usable, cards readable.
- Tablet/desktop: metrics and cards align consistently.
- Keyboard: nav, upload form, filters, document links, selector, buttons reachable with visible focus.
- Upload form: pending disables duplicate submit; success/error copy is readable.
- Document page: low-confidence/missing-data question is visibly flagged.
- Practice page: no session is silently created by rendering if preview-only behavior is implemented.
