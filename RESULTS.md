# Verification notes

## Azure Trainer 0.4.0

- Passed TypeScript, ESLint, 94 web tests, the standalone Next.js build and both Ruff checks. The parser passed 249 tests with five upstream SWIG deprecation warnings. Test databases were disposable and isolated.
- Checked radio grids, independent dropdowns, multiple checkboxes, selectable words, card placement and keyboard alternatives. Tested swapping placed cards by dragging, clearing a slot, switching a grid choice and retrying one item. Reloading preserved checked responses. Verified small layouts at 320, 375 and 390 CSS pixels in a desktop browser. These checks do not replace testing on a physical touch device.
- Verified trash, restore, conflict and group visibility, stale writes and manual corrections on synthetic data. Checked reindexing with missing and new rows and rejected a shifted graphic with an unchanged prompt. The schema and dependencies are unchanged.
- Checked synthetic page continuations, repeated headers, incomplete last choices, trailing blank pages and the boundary between two questions. Separate fixtures cover overlapping backgrounds, scanned captions, unruled and ruled tables, inline menus and ambiguous regions.
- A focused check of 40 previously extracted examples across two overlapping documents produced 40 usable control structures in the display and selection code and 31 supporting tables. Of those items, 38 required review. This is a targeted diagnostic sample, with possible duplicates. It measures neither accuracy of individual OCR labels nor unique question yield. No new corpus-wide benchmark was run. No private material or extracted labels are included here.

## Azure Trainer 0.3.0

- Passed type checking, ESLint, standalone Next.js build and 79 web tests. The local parser passed 197 tests with five upstream SWIG deprecation warnings. Both Ruff checks passed.
- Tested the ARM64 image with a read-only root filesystem, a private library, two CPUs and 1.5 GiB of memory. Used sequential multipart requests for upload tests. Checked the populated library, mixed sources, conflict filtering, mobile layout, keyboard alternatives, hotspot reselection, placements, scoring and local recovery.
- Reproduced an image-loading issue in Brave. Verified same-origin JPEG rendering and a group save in that browser. Browser settings stayed unchanged. Additional tests cover truncated origins, other ports, other sites and absent fetch metadata.
- Evaluated a private overlapping regression corpus with separate counts for occurrences, conflicts and eligible bank entries. Readers can use the [evaluation protocol](docs/benchmark-policy.md). No source PDFs or derived questions are part of the repository.
- After freezing the extraction rules, seven additional generated PDFs yielded 117 correct extractions out of 120 valid examples. Three remained in review. All 49 ambiguous or incomplete examples stayed ungraded. This is a controlled synthetic test from a known generator family. It does not measure real-world exam accuracy.
- Image context may repeat surrounding text and the source layout. Complex, cropped or unpaired visual exercises can require manual review.

## Azure Trainer 0.2.0

### Product flow

- Server-rendered library with one-file import, keyboard access, responsive layout and an original five-question example.
- Source-page preview, exact multi-answer grading, ungraded review, outcome filters, a question grid, browser-local recovery and shuffled or ordered practice.
- Matching prompts and ordered choices with conflicting keys are checked at read time. Both versions remain available for review. The schema stays unchanged.

### Reproducible checks

| Command | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm lint` | Passed |
| `pnpm test` | 28 passed |
| `pnpm build` | Passed, including the standalone bundle |
| `cd parser && .venv/bin/python -m pytest -q` | 97 passed, five upstream SWIG deprecation warnings |
| `cd parser && .venv/bin/ruff check .` | Passed |
| `cd parser && .venv/bin/ruff format --check .` | Passed |
| `docker compose up --build -d --wait` | Healthy on Linux ARM64 |

### Integration checks

- Used generated documents with a split question, a separate answer sheet, a scan, an encrypted file and unrelated subject matter. Verified file deduplication, invalid input responses and a persistent library after container recreation.
- Tested the private gateway with a synthetic login. Missing, duplicate and unexpected identities, an unexpected host, and a cross-origin submission were rejected.
- Compared imports from a private, overlapping set of PDFs with the previous parser. Verified the resulting review and practice counts after loading the full set. Inputs, extracted records, page images and per-file results stay outside the repository.
- Checked the empty and populated library, a mobile source preview, page navigation, single and multiple choices, keyboard focus, feedback, resuming after reload, changing sessions, result scores and the incorrect-answer filter. Checked narrow phone, tablet and desktop layouts. The native file dialog was not automated successfully. Upload behavior was exercised with multipart requests to the same route.
- The evaluation measures extraction and key coverage. It is not a benchmark of publisher correctness or a blind estimate of accuracy on unseen PDFs. Ambiguous forms, image questions, scans and incomplete answer sheets still require review.

## Earlier verification history

## Backend/tooling persistence hardening — 2026-04-26

### Resumen de entrega
Se cerró el slice backend/tooling del audit 0.3: lint queda desbloqueado, pytest/ruff dejan de depender del entorno local, la persistencia limpia snapshots fallidos y se guardan razones explícitas de confianza del parser.

### Cambios realizados
- Añadido `eslint-plugin-react-hooks` como dev dependency para satisfacer `eslint-config-next/core-web-vitals`.
- Ruff format aplicado solo a `parser/components/extractor/src/parser_extractor/azure_document_intelligence.py` y `parser/tests/test_azure_document_intelligence_adapter.py`.
- `parser/tests/test_settings.py` ahora usa `_env_file=None` en pruebas de defaults/validación/redacción, sin cambiar `get_parser_settings()` ni runtime `.env`.
- `persistParseFailure()` ahora es transaccional y borra preguntas/opciones antiguas del documento antes de marcar `parse_failed`.
- El guardrail de duplicados solo descarta pseudo-preguntas duplicadas que encajan en patrones explícitos de chrome/noise; duplicados reales se preservan con fingerprint de colisión.
- `Question.confidenceReasons` se añadió a Prisma como JSON, se persiste desde el payload y el tipo UI puede transportar esas razones.
- `docs/DATA_CONTRACT.md` actualizado con persistence snapshot, duplicate guardrail y `confidenceReasons`.

### Verificación ejecutada
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (4 files / 17 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest` ✅ (51 passed, 1 preexisting warning)
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run ruff check .` ✅
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run ruff format --check .` ✅

---

## Frontend deterministic exam text formatting — 2026-04-26

### Resumen de entrega
Se mejoró la legibilidad de stems y explicaciones largos sin reescribir contenido: el frontend ahora renderiza patrones de examen de alta confianza como bloques/listas seguros y alinea mejor las opciones largas.

### Cambios realizados
- `components/question-review.tsx`
  - añade helpers deterministas `normalizeExamTextInput`, `splitFlattenedExamText` y `formatExamText`.
  - renderiza pregunta y explicación con `FormattedExamText`, usando solo nodos React escapados; sin markdown, HTML crudo, LLM ni contenido inventado.
  - divide marcadores seguros (`Requirement 1:`, `Statement 1:`, `Box 1:`, `Step 1:`, `Task 1:`), bullets explícitos y listas con punto y coma solo cuando hay una etiqueta clara.
  - añade clases explícitas para label/texto de opciones.
- `components/ui.tsx`
  - alinea el `OptionList` compartido con las mismas clases de label/texto para no regredir previews.
- `app/globals.css`
  - añade estilos `.formatted-text` / `.formatted-list`.
  - fija la columna de label de opciones a `2rem`, fuerza wrapping de textos largos y mueve el badge de estado debajo del texto en anchuras medias/pequeñas.
  - mejora wrapping de detalles, explicaciones y referencias dentro del disclosure.
- `tests/exam-text-formatting.test.ts`
  - cubre splitting de marcadores flattened, preservación de newlines, bullets explícitos y listas con punto y coma etiquetadas vs prosa normal.

### Verificación ejecutada
- `COREPACK_HOME=/home/node/.cache/corepack pnpm exec vitest run tests/exam-text-formatting.test.ts` ✅ (5 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (4 files / 14 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅; Next build terminó con código 0 y mantiene el warning preexistente de `eslint-plugin-react-hooks` faltante durante lint interno.

### Restricciones respetadas
- No se tocó `.env`, secretos, provider config, OpenRouter/Azure credentials, parser, DB ni `var/debug/`.
- No se usó HTML crudo, markdown parser, LLM ni llamadas externas.

---

## Parser/normalizer option vote-suffix cleanup — 2026-04-25

### Resumen de entrega
Se corrigió la contaminación de opciones por sufijos de community vote/final answer en el parser, limpiando el texto normalizado en origen sin ocultarlo en React.

### Cambios realizados
- `parser/components/normalizer/src/parser_normalizer/questions.py`
  - añade helper para retirar solo sufijos finales tipo `A (100%)`/`B (76%)` asociados a la opción o a la respuesta final detectada.
  - aplica la limpieza en opciones multilinea/inline y de nuevo tras detectar `final_answer`, preservando `final_answer` e `is_correct`.
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - reutiliza la limpieza en `_assemble_options`, opciones inline fallback y salidas LLM-normalized.
  - acepta marcadores numéricos canónicos tipo `1.` para mantener verde la regresión existente de canonical pipeline.
- `parser/tests/test_normalizer.py` y `parser/tests/test_canonical_pipeline.py`
  - añaden cobertura Yes/No, A-D flattened, canonical wrapped, y casos negativos con porcentajes legítimos dentro del texto.

### Verificación ejecutada
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest tests/test_normalizer.py tests/test_canonical_pipeline.py` ✅ (15 passed)
- `PATH="$HOME/.local/bin:$PATH" make parser-test` ✅ (50 passed)
- Smoke local sin LLM: `PATH="$HOME/.local/bin:$PATH" PARSER_LLM_NORMALIZATION_ENABLED=false make parser-run-legacy PDF=var/uploads/az_104_sample_5p.pdf` ✅
  - job `az_104_sample_5p-fbe8c2f4393d-20260425T143906Z`
  - 15 preguntas, 10 `finalAnswer`, 0 matches `Yes/No <label> (%)` en option text.
- `PATH="$HOME/.local/bin:$PATH" make parser-lint` ⚠️
  - `ruff check` pasó.
  - `ruff format --check` sigue bloqueado por dos archivos preexistentes fuera del slice: `components/extractor/src/parser_extractor/azure_document_intelligence.py`, `tests/test_azure_document_intelligence_adapter.py`.

### Restricciones respetadas
- No se tocó UI, `.env`, secretos, provider config, DB ni `var/debug/`.
- No se hicieron llamadas Azure/OpenRouter; LLM quedó deshabilitado en gates/smoke.

---

## Frontend React/Next quiz/review refinement implementation — 2026-04-25

### Resumen de entrega
Se implementó la refinación minimalista para `/documents/[id]`: la página ya no muestra un dashboard de calidad, sino una experiencia de estudio interactiva donde se responde primero y se inspeccionan explicación/referencias después.

### Cambios realizados
- `app/documents/[id]/page.tsx`
  - elimina métricas/cajitas de calidad de la vista de documento.
  - la cabecera muestra principalmente `{n} questions`, estado, exam code y fecha.
  - parser notes no fatales pasan a un disclosure colapsado.
  - mantiene error callout solo para `parse_failed`.
- `components/question-review.tsx`
  - nuevo client island con estado local de respuestas.
  - opciones neutrales antes de responder, sin marcar la correcta.
  - al responder: verde para correcta, rojo para elegida incorrecta y verde para respuesta correcta.
  - explicación/referencias en disclosure post-respuesta.
  - soporte para opciones faltantes y respuesta correcta ausente.
  - progreso local, filtros `All/Unanswered/Correct/Incorrect/Needs review` y reset local.
- `app/globals.css`
  - estilos tokenizados para opciones, estados de respuesta, progreso, filtros, disclosures y warnings sutiles.
- `STATUS.md`, `RESULTS.md`, `logs/iterations/003.md`
  - actualizados con alcance y evidencias.

### Verificación ejecutada
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅
  - 3 test files passed
  - 7 tests passed
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅
  - build completo, exit code 0
  - Next sigue reportando durante lint interno el warning conocido de `eslint-plugin-react-hooks` faltante
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ⚠️
  - bloqueado por dependencia preexistente faltante: `eslint-plugin-react-hooks` referenciada por `eslint-config-next/core-web-vitals`

### Restricciones respetadas
- No se tocó `.env`, parser/provider config, DB local ni `var/debug/`.
- No se añadió framework externo.
- `/practice` no se modificó y conserva el comportamiento previo sin escritura DB en GET.

---

## Frontend architect quiz/review refinement — 2026-04-25

### Resumen de entrega
Se refinó el handoff de UI según el feedback de Alex tras probar `a8d479b feat: add professional review UI`. La nueva dirección reduce ruido visual y convierte la vista de documento en una experiencia de estudio: responder primero, ver explicación/referencias después.

### Cambios realizados
- `UI_SPEC.md`
  - replanteado hacia una UI minimalista centrada en responder preguntas.
  - document detail pasa a resumirse principalmente por `{n} questions`, progreso local y filtros.
  - warnings/calidad pasan a chips mínimos y `Parser notes` colapsado.
  - define `QuestionReviewCard`: opciones neutrales antes de responder; tras selección, verde si acierta, rojo en la elegida y verde en la correcta si falla.
  - explicación y referencias quedan ocultas en disclosure y solo aparecen tras responder.
- `COMPONENT_MAP.md`
  - añade handoff para `QuestionReviewList`, `QuestionProgressBar`, `QuestionFilterBar`, `QuestionReviewCard`, `AnswerOptionList`, `QuestionDetailsDisclosure` y `DocumentParserNotesDisclosure`.
- `DESIGN_TOKENS.md`
  - ajusta tokens/uso visual para estados de respuesta y avisos menos prominentes.
- `STATUS.md`, `logs/iterations/003.md`
  - actualizados con estado, handoff y verificación.

### Recomendaciones incluidas
- Progreso `answered/total` y score tras responder.
- Filtros `All`, `Unanswered`, `Incorrect`, `Needs review`.
- Reset local sin tocar DB.
- Parser warnings colapsados.
- Chips mínimos para señales útiles, no quality cards grandes.

### Verificación ejecutada
- `git diff --check` ✅

### Restricciones respetadas
- No se implementó código productivo.
- No se tocó `.env`, parser/provider config, DB, secretos ni `var/debug/`.
- No se añadió framework externo.

### Siguiente paso exacto
Lanzar `frontend.react-next` para implementar la spec refinada, principalmente en `/documents/[id]` con un client island de estado local para respuestas.

---

## Frontend React/Next UI implementation — 2026-04-25

### Resumen de entrega
Se implementó la UI MVP-professional definida por el frontend architect para `/`, `/documents/[id]` y `/practice`. La app deja de parecer un harness de debug: ahora tiene shell compartido, navegación clara, métricas, ingest guiado, tarjetas de revisión legibles, señales de confianza/review/missing data y un practice hub honesto.

### Cambios realizados
- `components/app-shell.tsx`
  - shell compartido con header, marca, nav `Documents` / `Practice` y estado activo accesible.
- `components/ui.tsx`
  - primitivas reutilizables: `PageHeader`, `MetricCard`, `StatusBadge`, `ConfidenceBadge`, `Callout`, `EmptyState`, `DocumentCard`, `QuestionCard`, `OptionList` y helpers UI puros.
- `app/globals.css`
  - tokens CSS, layouts responsive, estados semánticos, botones, badges/chips, callouts, filtros, cards y foco visible.
- `app/page.tsx`
  - dashboard con métricas de documentos/preguntas/review, ingest guiado y cards de documentos con CTA.
- `components/upload-form.tsx`
  - estados pending/success/error, botón deshabilitado durante parse, success con link directo a revisión y error legible.
- `app/documents/[id]/page.tsx`
  - cabecera de documento, métricas de calidad/readiness, warnings por notas, filtros por review/low confidence/missing fields y cards de preguntas largas con opciones, respuesta, explicación y referencias.
- `app/practice/page.tsx`
  - preview hub con selector, readiness panel, preview de hasta 20 preguntas y CTA deshabilitado. Se eliminó el side effect crítico: ya no llama `createPracticeSession()` en render ni escribe en DB por GET.
- `STATUS.md`, `RESULTS.md`, `logs/iterations/003.md`
  - actualizados con resumen y verificación.

### Verificación ejecutada
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅
  - 3 test files passed
  - 7 tests passed
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅
  - build completo; Next reportó durante lint interno el warning conocido de `eslint-plugin-react-hooks`, pero el proceso terminó con código 0.
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ⚠️
  - falla por dependencia preexistente faltante: `eslint-plugin-react-hooks` referenciada por `eslint-config-next/core-web-vitals`.

### Restricciones respetadas
- No se tocó `.env`, secretos, parser/provider config, DB local ni `var/debug/`.
- No se añadió framework UI externo.
- No se hicieron cambios backend/parser salvo evitar importar/usar la función mutante en `/practice`.
- No se usó OpenRouter para agentes.

### Deuda / próximos pasos
1. Añadir `eslint-plugin-react-hooks` como dev dependency si Alex quiere desbloquear lint.
2. Implementar una acción POST/server action real para iniciar sesiones de práctica cuando el flujo exista.
3. Persistir `confidenceReasons` en un slice backend futuro si se quieren warnings más específicos.

---

## Frontend architect handoff — 2026-04-25

### Resumen de entrega
Se convirtió el plan UI del planner en una especificación/handoff implementable para `frontend.react-next`. No se implementó código productivo. La entrega define IA/navegación, layout por ruta, componentes reutilizables, estados, reglas visuales para confidence/review/warnings, responsive, accesibilidad, data mapping y aceptación.

### Artefactos creados/actualizados
- `UI_SPEC.md`
  - especificación completa para `/`, `/documents/[id]`, `/practice` y shell compartido
  - estados empty/loading/error/success/review
  - reglas de confidence, review-needed y missing-data warnings
  - responsive behavior y accesibilidad
  - data mapping desde Prisma/lib actuales
  - fuera de alcance, aceptación y verificación
- `COMPONENT_MAP.md`
  - inventario de componentes propuestos
  - variantes, estados y reglas de uso
  - helpers UI derivados recomendados
- `DESIGN_TOKENS.md`
  - colores semánticos, tipografía, spacing, radius, shadows, breakpoints, foco e interacción
- `STATUS.md`
  - actualizado a `FRONTEND_ARCHITECT_HANDOFF_COMPLETE`
  - incluye notas directas para el próximo implementer

### Hallazgos relevantes
- La UI actual es suficientemente simple para un pass sin framework externo: mucho inline style, nav mínima, cards básicas y estados débiles.
- Los datos actuales alcanzan para mostrar señales útiles sin tocar backend: `status`, `detectedCount`, `lowConfidenceCount`, `notes`, `parseConfidence`, `needsReview`, `reviewStatus`, `finalAnswer`, `explanation`, `referencesRaw`, `options`.
- `confidenceReasons` existe en el payload/contract, pero no está persistido en Prisma. La spec lo marca como mejora opcional futura, no requisito de esta pasada.
- Punto crítico: `app/practice/page.tsx` llama `createPracticeSession()` durante render y eso crea una sesión en DB por GET. El handoff recomienda que `frontend.react-next` haga preview sin mutar o deje el CTA deshabilitado hasta tener un POST/server action deliberado.

### Verificación ejecutada
- Revisión documental y de código actual mediante lectura directa de:
  - `PLAN.md`, `STATUS.md`, `logs/iterations/003.md`, `RESULTS.md`
  - `app/`, `components/upload-form.tsx`, `lib/documents.ts`, `lib/contracts.ts`, `prisma/schema.prisma`, `app/globals.css`
- No se ejecutaron tests/build/typecheck porque esta pasada solo modifica documentación/handoff y no código productivo.

### Restricciones respetadas
- No código productivo implementado.
- No cambios en parser/provider config, `.env`, DB, secretos ni `var/debug/`.
- No OpenRouter para agentes; el handoff conserva default/session OpenAI Codex.
- No se añadió ni recomendó UI framework externo.

### Siguiente paso exacto
Lanzar `frontend.react-next` sobre este repo/branch para implementar solo la spec aprobada en:
1. `UI_SPEC.md`
2. `COMPONENT_MAP.md`
3. `DESIGN_TOKENS.md`
4. `STATUS.md`

El implementer debe mantener cambios pequeños, reutilizables y verificables, y reportar honestamente `pnpm lint` si persiste el blocker de `eslint-plugin-react-hooks`.

---

## Resumen histórico: reparse persistence fix
Se corrigió la persistencia de reparses del mismo PDF: `persistParsedDocument()` ahora trata cada payload como snapshot completo del documento. Si el `Document` ya existe por `sha256`, actualiza sus metadatos y reemplaza transaccionalmente todas sus preguntas/opciones por las del último parse, evitando que la UI mezcle preguntas antiguas contaminadas con el resultado limpio más reciente.

### Cambios realizados
- `lib/documents.ts`
  - dentro de `prisma.$transaction`, después de resolver/crear/actualizar el `Document`, se borran las opciones y preguntas existentes de ese `documentId`
  - el loop de persistencia pasa de `question.upsert()` incremental a `question.create()` después de la limpieza
  - se mantienen `fingerprint`, `sourceOrdinal`, confidence, review flags, references, topic y creación de options igual que antes para el nuevo payload
  - `persistParseFailure()` queda sin cambios para no alterar la semántica de fallos de reparse
- `tests/documents-persistence.test.ts`
  - añade test con SQLite/Prisma aislado en directorio temporal
  - parsea dos veces el mismo `sha256`
  - verifica que el `Document` conserva el mismo id, queda con las preguntas exactas del segundo payload y no sobreviven preguntas/opciones antiguas
- `STATUS.md`, `RESULTS.md`
  - actualizados con evidencias de verificación

### Verificación ejecutada en ese slice
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅
  - 3 test files passed
  - 7 tests passed
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ⚠️
  - falla por dependencia preexistente faltante: `eslint-plugin-react-hooks`
  - el plugin lo referencia `eslint-config-next/core-web-vitals`
  - no parece causado por ese slice

---

## Frontend React/Next addendum — 2026-04-25 parser/UI polish Phase B

### Resumen de entrega
Implementada la Fase B del plan `0.2 Polish plan — parser cleanup + calmer review UI details` sobre el flujo minimal de revisión de preguntas.

### Cambios realizados
- `components/question-review.tsx`
  - Las referencias dentro del disclosure de explanation/references ahora detectan URLs `http(s)` y las renderizan como links seguros con `target="_blank"` + `rel="noopener noreferrer"`.
  - Soporta `referencesRaw`, `references` como string, arrays y objetos simples, conservando el texto no-URL en líneas legibles.
  - La copia visible `Needs review` queda sustituida por `Review suggested`.
  - Añade motivos concretos en lenguaje claro a partir de `getQuestionWarnings`, `parseConfidence`, datos faltantes, `needsReview` y `reviewStatus`.
  - Añade una ayuda pequeña y colapsable: `Why review is suggested`, sin volver a meter cajas grandes ni mover el flujo al dashboard.
- `app/globals.css`
  - Estilos mínimos para referencias linkificadas y la ayuda colapsable.

### Verificación ejecutada
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (3 files / 7 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅
  - Build completó correctamente.
  - Sigue apareciendo el warning preexistente de ESLint: falta `eslint-plugin-react-hooks` requerido por `eslint-config-next/core-web-vitals`.
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ⚠️ bloqueado por la misma dependencia preexistente faltante: `eslint-plugin-react-hooks`.

### Restricciones respetadas
- No se tocó parser, `.env`, secretos, provider config, DB local ni `var/debug/`.
- Explanation/references siguen ocultas hasta responder, salvo preguntas sin opciones.

## Implementer addendum — 2026-04-26 duplicate fingerprint upload blocker

Fixed the urgent `az_104_sample_10p.pdf` upload blocker at the source and at persistence.

### Changes
- Parser canonical segmentation now treats footer/date/page chrome like `/19/23, 8:47 AM` and standalone time fragments as chrome, not question starts.
- Persistence now pre-deduplicates parse payload questions before Prisma writes:
  - repeated no-option low-value pseudo-questions are skipped with document notes;
  - non-low-value same-fingerprint collisions are preserved with deterministic collision fingerprints and a note;
  - document `detectedCount`, `lowConfidenceCount`, and status reflect the persisted question set.
- Added regressions for the footer/date chrome pattern and same-document duplicate fingerprint persistence behavior.

### Verification
- `PATH="$HOME/.local/bin:$PATH" uv --directory parser run pytest tests/test_normalizer.py tests/test_canonical_pipeline.py` ✅ (16 passed)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (3 files / 9 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅ (Next build exits 0; still reports the preexisting missing `eslint-plugin-react-hooks` lint integration warning)

### Restrictions respected
- No `.env`, secrets, provider config, OpenRouter/Azure credentials, DB reset/destructive cleanup, or `var/debug/` changes.

---

## Frontend React/Next addendum — 2026-04-26 shared formatter + review copy alignment

### Summary
- Extracted deterministic exam text formatting and URL linkification into `components/exam-text.tsx` for reuse across review and preview surfaces.
- Reused `FormattedExamText` in `QuestionCard`/practice previews and detail explanations so long Azure stems no longer fall back to single-paragraph rendering.
- Replaced remaining app-facing `Needs review` copy with `Review suggested` / `Questions to check` language.
- Fixed the home review metric double-count by separating low-confidence question count from document review-status count.
- Improved answer button accessibility with option text/result labels and locked disabled state after an answer is selected.
- Surfaced persisted `confidenceReasons` through the existing small review-reason disclosure when present.

### Verification
- `COREPACK_HOME=/home/node/.cache/corepack pnpm exec vitest run tests/exam-text-formatting.test.ts` ✅ (5 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ (4 files / 17 tests)
- `COREPACK_HOME=/home/node/.cache/corepack pnpm build` ✅

### Scope notes
- No parser, `.env`, secrets, provider config, OpenRouter/Azure credentials, Prisma migrations, DB reset/destructive cleanup, or `var/debug/` changes.
