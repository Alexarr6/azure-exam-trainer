# Azure Trainer · study flow

People on a phone or desktop arrive with a study PDF. They want to start answering questions and be able to check ambiguous material against the original. The shell uses Spanish for navigation and preserves the language of the source. It runs in a private, single-user environment. Keep the existing App Router and global CSS, with no external assets.

## Library · /

Render a fresh server-side list with compact metadata. A single prominent drop target accepts one PDF, with a file picker for keyboards and phones. Selection previews the name and size, accepts an optional exam code, and requests explicit import. Communicate invalid input, busy state, success and retry in place. The library distinguishes ready items from items needing review. A short original example works without an upload and stays separate from personal results.

## Review · /documents/[id]

Show the document name, progress and an entry point for practice. Let the learner move between questions by index, filter by outcome or review flag and return to the source page on demand. Keep options and the explicit check button ahead of feedback. Support multiple selections. Do not mark an unverified answer as wrong. Reveal rationale and external references on request. Original page images may reveal solutions, so open them deliberately. Preserve answers per document on the current device. Reset requires confirmation.

## Practice · /practice

Select a document on the server and use a focused local quiz for eligible questions. Offer a new shuffled selection or the source order. Restore the last attempted session on the same browser. Score exact sets of labels. When the same prompt and choices have different keys across documents, expose a conflict filter and keep every affected question out of practice. Keep visual or ambiguous exercises in review. Offer a result with a retry path. A missing or unsuitable document has a route back to its review or library.

## Interaction

Server components own document access. Client islands handle file events, study state, filters and local progress. Do not send PDF contents to remote providers from the web app. Load a page image only on request. Use real controls, visible keyboard focus, a skip link, live feedback and non-color state cues. Keep a single readable column on small screens. No hover-only actions. Avoid animation when reduced motion is requested.
