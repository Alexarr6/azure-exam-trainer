# DESIGN_TOKENS.md — MVP visual system

Use these as CSS custom properties in `app/globals.css`. Keep the system small; this is an MVP-professional pass, not a brand redesign.

## Color roles

### Base
- `--color-bg`: page background, light cool gray (`#f4f7fb` or similar)
- `--color-surface`: cards/header (`#ffffff`)
- `--color-surface-muted`: subtle sections (`#f8fafc`)
- `--color-border`: default border (`#e2e8f0`)
- `--color-border-strong`: stronger dividers (`#cbd5e1`)

### Text
- `--color-text`: primary (`#142033`)
- `--color-text-muted`: secondary (`#52607a`)
- `--color-text-subtle`: captions (`#64748b`)
- `--color-text-inverse`: text on dark/primary (`#ffffff`)

### Semantic
- `--color-primary`: main action (`#2563eb`)
- `--color-primary-strong`: hover/active (`#1d4ed8`)
- `--color-success-bg`: `#dcfce7`
- `--color-success-text`: `#166534`
- `--color-warning-bg`: `#fef3c7`
- `--color-warning-text`: `#92400e`
- `--color-error-bg`: `#fee2e2`
- `--color-error-text`: `#991b1b`
- `--color-info-bg`: `#dbeafe`
- `--color-info-text`: `#1d4ed8`
- `--color-neutral-bg`: `#e2e8f0`
- `--color-neutral-text`: `#334155`

Rules:
- Never communicate state with color only; include text/icon/shape.
- Use semantic roles, not ad-hoc per component colors.

## Typography

Current stack can remain system/Arial for this slice.

Suggested tokens:
- `--font-sans`: `Arial, Helvetica, sans-serif`
- `--text-xs`: `0.75rem` / 12px
- `--text-sm`: `0.875rem` / 14px
- `--text-md`: `1rem` / 16px
- `--text-lg`: `1.125rem` / 18px
- `--text-xl`: `1.5rem` / 24px
- `--text-2xl`: `2rem` / 32px

Line-height:
- Body: `1.55`
- Headings: `1.15–1.25`
- Long question text: `1.65`

## Spacing scale

Use a compact 4px-based scale:
- `--space-1`: `4px`
- `--space-2`: `8px`
- `--space-3`: `12px`
- `--space-4`: `16px`
- `--space-5`: `20px`
- `--space-6`: `24px`
- `--space-8`: `32px`
- `--space-10`: `40px`
- `--space-12`: `48px`

Rules:
- Cards: 16–24px padding.
- Page sections: 16–24px gap mobile, 24–32px desktop.
- Form fields: at least 8px gap between label/help/input.

## Radius

- `--radius-sm`: `8px`
- `--radius-md`: `12px`
- `--radius-lg`: `16px`
- `--radius-pill`: `999px`

Rules:
- Buttons/inputs: `12px`.
- Cards: `16px`.
- Badges/chips: pill.

## Shadows

- `--shadow-card`: `0 12px 30px rgba(15, 23, 42, 0.08)`
- `--shadow-soft`: `0 6px 18px rgba(15, 23, 42, 0.06)`

Rules:
- Use shadows sparingly.
- Nested cards should use borders, not stacked heavy shadows.

## Layout

- `--container-max`: `1120px`
- `--content-max`: `82ch` for prose/question stems
- `--header-height`: do not hard-code unless sticky header is introduced

Breakpoints:
- Mobile: default
- `--bp-sm`: `640px`
- `--bp-md`: `768px`
- `--bp-lg`: `1024px`

Responsive rules:
- Mobile first.
- Metrics: 1 column mobile, 2 columns tablet, 3–4 columns desktop.
- Cards/lists: stack by default.
- Avoid horizontal scroll except intentionally scrollable filter pill rows.

## Focus and interaction

Focus ring:
- `--focus-ring`: `0 0 0 3px rgba(37, 99, 235, 0.28)`

Interaction rules:
- Links/buttons must have visible hover and focus.
- Disabled state uses reduced opacity plus explanatory text when needed.
- Native controls are acceptable; do not over-customize file input/select.

## Component variants summary

Buttons:
- Primary: primary background, inverse text.
- Secondary: white/subtle background, border, primary or text color.
- Ghost: transparent, text color, hover surface.
- Danger: error role, only if destructive action is introduced.

Badges/chips:
- Success, warning, error, info, neutral.

Callouts:
- Use matching semantic bg/text and border.
