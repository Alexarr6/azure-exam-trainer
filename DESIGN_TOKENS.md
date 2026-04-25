# DESIGN_TOKENS.md — Minimal study UI visual system

Keep the existing tokenized CSS direction, but tune usage toward a calmer quiz/review surface.

## Color roles

### Base
- `--color-bg`: `#f4f7fb`
- `--color-surface`: `#ffffff`
- `--color-surface-muted`: `#f8fafc`
- `--color-border`: `#e2e8f0`
- `--color-border-strong`: `#cbd5e1`

### Text
- `--color-text`: `#142033`
- `--color-text-muted`: `#52607a`
- `--color-text-subtle`: `#64748b`
- `--color-text-inverse`: `#ffffff`

### Actions and answer states
- `--color-primary`: `#2563eb`
- `--color-primary-strong`: `#1d4ed8`
- `--color-success-bg`: `#dcfce7`
- `--color-success-border`: `#86efac`
- `--color-success-text`: `#166534`
- `--color-error-bg`: `#fee2e2`
- `--color-error-border`: `#fca5a5`
- `--color-error-text`: `#991b1b`
- `--color-warning-bg`: `#fef3c7`
- `--color-warning-border`: `#fcd34d`
- `--color-warning-text`: `#92400e`
- `--color-info-bg`: `#dbeafe`
- `--color-info-text`: `#1d4ed8`
- `--color-neutral-bg`: `#e2e8f0`
- `--color-neutral-text`: `#334155`

Rules:
- Answer correctness can use green/red, but must also include text labels: `Correct`, `Your answer`, `Correct answer`.
- Warnings should be subtle chips/disclosures unless they block the task.

## Typography

- `--font-sans`: `Arial, Helvetica, sans-serif`
- `--text-xs`: `0.75rem`
- `--text-sm`: `0.875rem`
- `--text-md`: `1rem`
- `--text-lg`: `1.125rem`
- `--text-xl`: `1.5rem`
- `--text-2xl`: `2rem`

Line-height:
- Body: `1.55`
- Question stems: `1.65`
- Option text: `1.45–1.55`

## Spacing

- `--space-1`: `4px`
- `--space-2`: `8px`
- `--space-3`: `12px`
- `--space-4`: `16px`
- `--space-5`: `20px`
- `--space-6`: `24px`
- `--space-8`: `32px`
- `--space-10`: `40px`
- `--space-12`: `48px`

Quiz/review usage:
- Question card padding: `16px` mobile, `20–24px` desktop.
- Option row gap: `8–12px`.
- Large metric grids are discouraged on document detail.

## Radius

- `--radius-sm`: `8px`
- `--radius-md`: `12px`
- `--radius-lg`: `16px`
- `--radius-pill`: `999px`

Usage:
- Option rows: `12px`.
- Cards: `16px`.
- Chips/pills: pill.

## Shadows

- `--shadow-card`: `0 12px 30px rgba(15, 23, 42, 0.08)`
- `--shadow-soft`: `0 6px 18px rgba(15, 23, 42, 0.06)`

Use shadows lightly. Prefer borders for nested option/detail states.

## Layout

- `--container-max`: `1120px`
- `--content-max`: `82ch`

Breakpoints:
- Mobile: default
- `--bp-sm`: `640px`
- `--bp-md`: `768px`
- `--bp-lg`: `1024px`

Question layout rules:
- Single-column question flow at every breakpoint.
- No cramped two-column question/detail layout.
- Filter pills may wrap or horizontally scroll on mobile.

## Focus and interaction

- `--focus-ring`: `0 0 0 3px rgba(37, 99, 235, 0.28)`

Required interactive states:
- Option neutral
- Option hover
- Option focus
- Option selected/correct
- Option selected/incorrect
- Correct answer after incorrect
- Details disclosure open/closed
- Filter active/inactive
- Reset button normal/focus

Touch targets should be at least 44px high where practical.

## Component class suggestions

These are naming suggestions, not hard requirements:
- `.question-review-list`
- `.question-progress`
- `.question-filter-bar`
- `.question-review-card`
- `.answer-option`
- `.answer-option-selected-correct`
- `.answer-option-selected-incorrect`
- `.answer-option-correct-answer`
- `.question-result`
- `.question-details`
- `.parser-notes-disclosure`
