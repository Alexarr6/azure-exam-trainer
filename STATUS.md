# Azure Trainer 0.3.0

The private single-user workflow covers PDF import, document review, original-page preview, scored practice and recovery in the same browser.

- The Next.js web application uses the local PyMuPDF adapter. The Docker image includes OCR data for English and Spanish.
- The web application and CLI share the canonical model. Browser uploads do not write debug artifacts or use external providers.
- The existing SQLite schema is unchanged. Group-level disagreement is computed when reading questions and summary counts.
- Progress stays in the current browser. There is no cross-device answer synchronization or multi-user access control.
- Practice supports unique questions across files, visual context, image grids, lists and placement exercises. Incomplete layouts, unconfirmed OCR and unresolved disagreements stay in review.
- Manual corrections and refreshed readings preserve the source fields. The optional local assistant has no authority over grades.

See [the setup guide](README.md) and [verification notes](RESULTS.md).
