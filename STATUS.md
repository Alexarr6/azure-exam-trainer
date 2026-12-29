# Azure Trainer 0.4.0

The private single-user workflow covers PDF import, document review, original-page preview, scored practice and recovery in the same browser.

- The Next.js web application uses the local PyMuPDF adapter. The Docker image includes OCR data for English and Spanish.
- The web application and CLI share the canonical model. Browser uploads do not write debug artifacts or use external providers.
- The existing SQLite schema is unchanged. Group-level disagreement is computed when reading questions and summary counts.
- Progress stays in the current browser. There is no cross-device answer synchronization or multi-user access control.
- Review and practice share native grids, menus, selectable words, checkboxes and cards. Display-only recovery never supplies a score. Original images remain available for comparison. Complex diagrams and hand-marked zones can still require the image.
- The library supports reversible archiving and explicit per-document reindexing. Existing imports are left in place during upgrades. Page continuations and incomplete tail handling are applied on subsequent imports or explicit rereads.
- Manual corrections and refreshed readings preserve the source fields. The optional local assistant has no authority over grades.

See [the setup guide](README.md) and [verification notes](RESULTS.md).
