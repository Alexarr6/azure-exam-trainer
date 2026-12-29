# Azure Trainer

Turn a study PDF into a private, searchable library of practice questions. The interface is in Spanish and leaves the source material in its original language. Try the five built-in questions first, or bring a PDF you have permission to use.

## Run locally

Install Docker with Compose v2 and start the application from the repository root.

```sh
docker compose up --build -d --wait
docker compose ps
```

Open [Azure Trainer on localhost](http://127.0.0.1:8782). Use `TRAINER_PORT=8783 docker compose up --build -d --wait` if the default port is busy. No provider keys are required for the web application. The image includes the local parser and English and Spanish OCR data.

1. Drop one or more PDFs on **Del PDF al test** or choose **Elegir PDF**. Set a common certification or group for related files. Choose **Extraer preguntas**. The app processes each file in sequence.
2. Open **Repasar** to check an individual source. **Original** opens the page. Filter by format, ungraded activities or conflicts. Use **Corregir o completar** for a manual correction, or **Grupo** to move a source between banks.
3. Choose **Practicar banco** to combine eligible questions across sources, or **Practicar** to focus on one document. Choose 10, 20, 50 or all eligible questions. Shuffle the selection or keep the document order. For multiple choices the whole set must match.
4. Review the score and mistakes. **Continuar la última sesión** resumes the last attempted practice in this browser.

## Reading the results

| Label | Meaning |
| --- | --- |
| Con nota | The source, a corroborating copy or a confirmed manual correction supplies a complete answer. |
| Sin nota | Check the source. Examples include open responses, incomplete layouts, unconfirmed OCR and missing or unclear keys. |
| En conflicto | The group contains incompatible keys for a question. The conflicting entries stay available for review. |

A grade measures agreement with the source. The application cannot certify that a publisher's key is correct. It never uses a majority vote to resolve disagreement. Conflict detection and selection run at read time within a group. Unassigned files share one bank. Adding a document can change the next practice selection without changing previous source records. Refresh an open session after importing other material.

### Interactive questions

- Open **Interactivas sin nota** in a document row to go straight to exercises that need review. **Practicar** uses questions with a verified answer. **Repasar** also lets you answer exercises that cannot yet be scored.
- Select a choice in each row, check multiple boxes, tap individual words or fill the gaps in a sentence. A selection updates the sentence immediately. Drag a card by its handle, or select it and then activate its destination with a tap, click or keyboard. **Usar listas desplegables** provides the same placements without dragging.
- **Limpiar respuesta** clears the current selection. After checking, **Volver a intentar** opens that question again and leaves the other responses intact.
- Text controls and tables are built on demand from the question side. Some scans have uncertain labels. Compare them with **Original** before confirming a correction. Unrecognized diagrams stay available as references. If the controls cannot be recovered, record a free-text response or open **Corregir o completar** in review.
- Scoring is a separate step. The reader needs an explicit key, compatible printed solution marks, an unambiguous linked source or a manual correction. Recovering a button or label alone never establishes the answer.

### Banks and corrections

- Practice uses one representative per prompt, ordered options and response shape. It normalizes spacing and some print layout differences. Graphic comparisons also use the blank image. Related wordings may remain separate. A missing key requires a matching, unambiguous source in the group. A similar question number alone cannot supply an answer.
- Corrections are stored separately from source fields. A documented correction with a Microsoft Learn link and supporting explanation can resolve a dispute. The reviewer is responsible for checking the link. An optional browser-local writing assistant only runs with an already available model. It cannot change a grade.

### Managing a source

Use the three-dot menu in **Mi biblioteca**. Every operation requires confirmation.

- **Mover a la papelera** takes a source out of the library, practice and conflict checks. **Papelera** → **Restaurar** brings it back with its group, file, reading and corrections. This is reversible and does not free disk space. Restore an archived file before trying to import the same bytes.
- **Reindexar** rereads the selected PDF locally. Existing files are never reindexed on startup. The reader verifies the file hash, page count, document version and the identity and location of edited questions before committing a new reading. It retires unmatched unedited fragments, keeps the original records and stops if a correction could be lost. Back up the entire stopped volume before an upgrade.
- The display reader can recover a missing control from the current page or up to three subsequent pages in an older entry. It requires a unique prompt and a boundary before the solution. A new import or an explicit reindex also checks page continuations and omits clearly unfinished end fragments. A missing key on its own does not discard an otherwise complete item.

## Privacy and storage

- This is a **single-user** application. The local Compose configuration publishes only on `127.0.0.1`. Keep it on a trusted machine. Do not expose it directly to the internet.
- A named Docker volume, `library`, holds the SQLite database and original PDFs under `/data`. The image initializes a missing database from a blank template. It does not migrate an existing library. Reuploading the same bytes opens the active document or asks you to restore it from the trash.
- `docker compose stop` and `docker compose start` leave the library intact. Keep the same Compose project name when updating. Back up the entire stopped volume before changing versions. Removing the volume removes the library.
- Progress is stored separately in browser local storage. Clearing site data or changing devices loses the local resume point. Preview images are rendered on demand. The browser never receives a server filesystem path.
- The web flow uses only local extraction. Optional provider integrations in the development CLI have separate configuration and can send data off the machine. Keep study material, credentials, preview images, databases and derived datasets out of Git and Docker build contexts.

### Optional private access

The image also supports a [Tailscale Serve reverse proxy](https://tailscale.com/docs/features/tailscale-serve#identity-headers). Set `TRAINER_ACCESS=tailnet`, `TRAINER_HOST` to the exact device DNS name with HTTPS port, and `TRAINER_LOGIN` to the allowed Tailscale login. Keep these values outside version control. Recreate the service and point [Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) at `http://127.0.0.1:8782`. Use an untagged client that provides the expected user identity.

The gateway checks the host, a single identity header and the origin of browser submissions. If the browser sends the scheme and hostname without the port, the gateway requires the full origin including the port in the same-origin referrer, same-origin fetch metadata, and the expected non-simple action or upload header. An explicit different port is always rejected. Referrers stay within the application. Only trust identity headers inserted by Serve. Keep the backend restricted to loopback and local processes trusted. Do not use Funnel. An authenticated `HEAD /` reports `X-Trainer-Activity` as `idle` or `importing` without returning the library. The image health check tests the internal application separately.

## Extraction and limits

The web upload route validates file size and PDF signature, computes a content hash and invokes `parser/study.py` in a bounded subprocess. PyMuPDF reads positioned text. The normalizer handles numbered and unnumbered prompts, wrapped options, inline labels, separate answer sheets, explanations and references. Review flags preserve ambiguous items. Original pages remain the authoritative source for layout and images.

| Limit | Value |
| --- | --- |
| Upload | One PDF per request, up to 64 MiB per file |
| Document | 1,500 pages, 8 million recognized characters, 5,000 candidates |
| OCR | Up to 40 qualifying image pages, plus at most 96 bounded regions within a 120 megapixel budget per PDF |
| Time | Five minutes per import or reindex, 20 seconds per preview or exercise reader request |

Password-protected files are rejected. Sparse, complex multi-column or image-heavy layouts can lose structure. Split large scans into smaller PDFs. OCR needs corroboration or manual review. The application reads printed keys and visible marks. It does not solve the exam or invent absent answers. See the [evaluation protocol](docs/benchmark-policy.md).

## Develop

Use Node.js 22, pnpm 10.32.1, Python 3.12 and uv. The following commands initialize a **new disposable local database** only. The guard stops if the target already exists.

```sh
pnpm install --frozen-lockfile
uv sync --directory parser --frozen
export DATABASE_URL="file:$PWD/var/db/study.db"
pnpm db:generate
mkdir -p var/db
( set -C; : > var/db/study.db ) && pnpm exec prisma db push --skip-generate
pnpm exec next dev --hostname 127.0.0.1
```

The local web worker defaults to `parser/.venv/bin/python`. Set `PARSER_PYTHON` to override it or `TESSDATA_PREFIX` to a local tessdata directory with `eng` and `spa`. Keep `UPLOAD_DIR` outside the public directory. The web worker ignores provider settings.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
uv run --directory parser --frozen python -m pytest -q
uv run --directory parser --frozen ruff check .
uv run --directory parser --frozen ruff format --check .
```

### Evaluate on your own PDFs

Keep the input directory outside the checkout. The benchmark reports per-file aggregate coverage to stdout, ordered by file name. It excludes library-wide conflict resolution. Count repeated excerpts separately and check a sample against the source before interpreting a change in coverage.

```sh
parser/.venv/bin/python parser/benchmark.py /path/to/private/pdfs
make parser-run PDF=/path/to/private/example.pdf EXTRACTOR=local_layout
```

The second command is the developer CLI. It can write local diagnostic artifacts. The browser upload route does not use this artifact path.

## Project map

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js App Router, uploads, review, practice and private image responses |
| `components/` | Interactive library, file selection, answer feedback and local progress |
| `lib/` | Validated parser contract, grading, conflict checks and persistence |
| `parser/` | Local extractor, canonical model, normalization, CLI and tests |
| `prisma/` | SQLite data model |
| `deploy/server.mjs` | Container entry point, request guards and activity reporting |

See [verification notes](RESULTS.md), [current status](STATUS.md) and [UI design](UI_SPEC.md).
