# Interface responsibilities

| Area | Responsibility |
| --- | --- |
| AppShell | Header, active nav, local storage notice, skip link and main landmark |
| Library | Server-rendered metadata and direct links to review or practice |
| UploadForm | Drop target, file validation, optional label, pending state, retry and completion |
| Study | Single-question navigation, filtering, local progress and results |
| Question | Native radio/checkbox choices, ungraded items, feedback, rationale and references |
| Source viewer | Explicit access to one page of the local PDF at a time |
| FormattedExamText, LinkifiedText | Source formatting and safe HTTP links |
| Study rules | Pure functions for eligibility and exact-set grading |

The shell, library and page wrappers own navigation and data reads. Only interactive surfaces need browser state. Keep parser internals out of the component tree.

## Combined library

- The bank projection owns normalized grouping, key provenance, conflicts and conservative cross-document joins. It is shared by the library, practice and the report.
- Source context owns pre-answer crops. The full-page viewer remains a separate explicit action.
- The correction editor owns the local draft and evidence. The server validates edits and keeps extraction records intact.
- Structured responses use native selectors for each row and offer drag and drop as a convenience.

Native answer controls share the existing question selection state. A server-only reader resolves labels for the current exercise. The original viewer remains a reference. Library actions submit versioned changes, and the server owns membership of each bank.
