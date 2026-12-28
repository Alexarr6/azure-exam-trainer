# Azure Trainer 0.2.0

The private single-user workflow covers PDF import, document review, original-page preview, scored practice and recovery in the same browser.

- The Next.js web application uses the local PyMuPDF adapter. The Docker image includes OCR data for English and Spanish.
- The web application and CLI share the canonical model. Browser uploads do not write debug artifacts or use external providers.
- The existing SQLite schema is unchanged. Library-wide disagreement is computed when reading questions and summary counts.
- Progress stays in the current browser. There is no cross-device answer synchronization or multi-user access control.
- Scans, ambiguous keys, conflicts and visual exercises stay in review. Recheck the original whenever the layout carries meaning.

See [the setup guide](README.md) and [verification notes](RESULTS.md).
