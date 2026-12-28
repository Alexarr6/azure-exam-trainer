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
