# Azure Trainer · study flow

People on a phone or desktop bring one or several PDFs. Keep the Spanish interface, preserve the source language and retain a private, single-user deployment. Existing Next.js App Router paths stay usable. No authentication changes, schema migrations or hosted processing.

## Library · /

The primary action imports PDFs from a picker or drop target. A batch has one optional certification, one progress line per file and retry for unsuccessful files only. Upload one file per request, sequentially. The library separates source records, conflicts and unique playable questions. Certification cards link to combined practice. The review queue leads to each original document with its page reference. Keep the original five-item demo available without data.

## Review · /documents/[id]

Keep every source record in order. Allow direct entry to unresolved items, jumps, conflict and review filters. Label answer provenance. Show the original on demand and a bounded question crop without the answer for visual exercises. Block graded submissions while the required context cannot be displayed. Allow corrections to the question, choices and key without altering the PDF or extracted text. Support row-based tables, ordering and matching with native controls, including a non-drag path. Require a deliberate confirmation before saving. Keep conflicting keys out of automatic practice until a person checks the source. Provide a Microsoft Learn link and a field for the evidence used. On-device assistance is optional and must never commit a change.

## Practice · /practice

Select a certification bank or a document. Offer shuffled or ordered rounds and browser-local resume. Deduplicate by normalized prompt and ordered choices before sampling. The bank never matches different certifications by a shared number. Answer sheets must support an unambiguous exact match. Suppress conflicting answers. Recompute saved results from current keys and discard obsolete selections.

## Interaction

Server components own document access. Browser state handles the import queue, filters, drafts, dialogs and progress. Server actions validate edits. Private same-origin image requests render only validated pages or stored windows. On a failed load, retry twice, then offer a manual retry. Render text controls independently of image previews. Only manually marked image zones need the image to decode. Preserve keyboard alternatives. Use 44 px controls, visible keyboard focus, a skip link, live feedback and non-color state cues. Provide fallback text and the PDF viewer when context or AI is unavailable. The narrow layout stacks actions and keeps long file names inside the viewport. No hover-only actions. Avoid animation when reduced motion is requested.

## Native answers and library maintenance

In review and practice the learner first reads the prompt and relevant data. The answer surface is made of text, radio groups, checkboxes, lists and movable cards. Place a card by dragging, or pick a card and activate a destination. Always support changing and clearing a selection before submission. A source scan belongs in an optional comparison view. A required diagram remains visible as supporting context. Never present an empty interactive surface. Uncertain readings offer an ungraded attempt and a path to manual correction. Missing keys cannot become scores through text recognition.

Use the current library route and a document-specific actions dialog. Removing a document requires confirmation, immediately excludes it from practice, conflicts and review after a successful server response, and allows restoration in the same library. Reindexing always requires a separate explicit action, preserves source identity and protects manual edits. Display pending, stale, busy and failure states. Keep archived originals private. Never schedule a reindex when visiting the library.
