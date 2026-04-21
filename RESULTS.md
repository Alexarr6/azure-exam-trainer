# RESULTS.md

## Resumen de entrega
Se dejó el repo arrancable con una web Next.js 15 + TypeScript, persistencia Prisma + SQLite y un parser Python 3.12 con `uv`, estructura Polylith y PyMuPDF. El MVP ya acepta PDFs locales con texto embebido, extrae preguntas/opciones/respuesta final/explicación/referencias, persiste el resultado y lo muestra en pantallas mínimas de revisión y práctica.

## Cambios realizados
- Bootstrap reproducible de la app web y del workspace Python.
- Configuración base de calidad: ESLint, TypeScript, Vitest, Ruff, pytest y pre-commit.
- Esquema Prisma inicial para `Document`, `Question`, `Option`, `PracticeSession` y `PracticeAttempt`.
- Contrato canónico de datos en `docs/DATA_CONTRACT.md`.
- API de upload y bridge Node→Python mediante `uv`.
- Extractor PyMuPDF usando `page.get_text("blocks")` con orden por posición.
- Normalizador heurístico para preguntas, opciones, answer, explanation, references y topic.
- Persistencia idempotente por `sha256` de documento y fingerprint de pregunta.
- Pantallas MVP para ingestión, revisión por documento y vista preliminar de práctica.

## Evidencias de verificación
- `pnpm lint` → OK
- `pnpm typecheck` → OK
- `pnpm test` → OK
- `pnpm build` → OK
- `uv --directory parser run pytest` → OK
- `uv --directory parser run ruff check .` → OK
- `uv --directory parser run ruff format --check .` → OK
- `uv --directory parser run pre-commit run --all-files` → OK
- Smoke test real:
  - PDF controlado generado con PyMuPDF en `var/uploads/sample-azure.pdf`
  - `curl -X POST -F 'examCode=AZ-900' -F 'file=@...sample-azure.pdf;type=application/pdf' http://127.0.0.1:3000/api/documents/upload` → OK
  - Validación SQLite posterior en `var/db/app.db` → documento `AZ-900` persistido con 1 pregunta, respuesta `B`, topic `Storage`

## Pendientes / limitaciones
- No hay OCR todavía, solo punto de extensión reportado por métricas.
- La UI de revisión aún es solo de inspección, no edición manual persistente.
- La heurística actual asume patrones de pregunta relativamente regulares.
- La política de no sobrescritura de preguntas editadas manualmente queda preparada en esquema, pero no aplicada todavía en la UI.

## Recomendaciones siguientes
- Añadir edición manual por pregunta y transición explícita de estados `needs_review` → `approved`.
- Introducir fixtures PDF adicionales con layouts variados para endurecer heurísticas.
- Añadir topic filtering real y evaluación de respuestas en sesiones de práctica.
- Implementar adaptador OCR opcional detrás de feature flag local.

## Resumen git
- Branch: `iter/001`
- Últimos commits:
  - `881b941` chore: lock parser python dependencies
  - `67038fb` feat: add pdf ingestion and structured parser mvp
  - `f478bc7` feat: define normalized schema and local persistence
  - `2150616` chore: bootstrap web and parser workspaces with quality gates
- Rollback/review hint: `f478bc7` deja la base de datos/contrato lista; `2150616` deja el bootstrap mínimo; `881b941` es el último commit de cierre para reproducibilidad Python.
