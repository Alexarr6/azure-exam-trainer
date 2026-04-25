## 0. UI improvement plan — MVP-professional product shell and review surface

### Executive decision
The parser is now good enough to stop treating the app like a debug harness. The next slice should be a frontend-significant UI pass: **planner -> frontend architect -> frontend.react-next**. Keep it MVP-professional: stronger hierarchy, better navigation, readable long questions, and fast quality signals. Do **not** redesign backend parsing, `.env`, provider config, Prisma schema, or `var/debug/` in this slice.

### Scope
In scope:
1. Redesign the product shell and navigation across `/`, `/documents/[id]`, and `/practice`.
2. Turn upload/ingest into a clear workflow with parse status, success/error states, and next actions.
3. Replace flat document/question cards with scannable quality-first layouts.
4. Surface confidence, review state, warnings/reasons, counts, and missing fields without requiring raw debug files.
5. Improve empty, loading/pending, error, and review-needed states.
6. Keep implementation within existing Next.js 15 App Router + React 19 + Prisma/SQLite patterns.

Out of scope:
- No parser, Azure/OpenRouter, `.env`, credentials, or provider changes.
- No destructive DB reset or local data cleanup.
- No new external UI framework unless frontend architect makes a very strong case; CSS modules/global CSS and small reusable components are enough.
- No full practice engine rebuild; `/practice` gets a credible hub/preview, not a whole exam simulator.

### Screens and components to redesign

#### Shared shell
- Add an app-level header/nav with product name, primary links: `Documents`, `Practice`, optionally `Review`.
- Add a dashboard-style page structure: hero/status summary, primary action, secondary navigation.
- Introduce reusable UI primitives instead of repeated inline styles:
  - `AppShell` / `TopNav`
  - `PageHeader`
  - `MetricCard`
  - `StatusBadge` with semantic variants
  - `ConfidenceBadge` / confidence meter
  - `EmptyState`
  - `Callout` / warning panel
  - `QuestionCard`
  - `OptionList`

#### `/` ingest + document list
- Replace generic upload card with a guided ingest panel:
  - step copy: upload -> parse -> review -> practice;
  - exam code/file inputs;
  - submit disabled/pending state;
  - parse progress copy while `fetch` is running;
  - success panel with direct link to parsed document;
  - error panel with retry guidance and raw error text kept readable.
- Add overview metrics above recent documents:
  - total documents;
  - total parsed questions;
  - needs-review count / low-confidence count;
  - latest parse status.
- Document cards should show title, filename, status, question count, low-confidence count, updated date if available, and clear CTA: `Review questions`.
- Empty state: explain what to upload and what the app will produce.

#### `/documents/[id]` document review
- Add a sticky-ish document summary/header with:
  - title/file;
  - status badge;
  - page count;
  - detected questions;
  - low-confidence/review count;
  - parser version if available;
  - CTA to practice hub filtered by document.
- Add quality/readiness panel:
  - high-confidence vs review-needed summary;
  - warnings/reasons where available from persisted fields;
  - if no explicit warning data exists, derive visible signals from `parseConfidence`, `needsReview`, missing answer/explanation/references/options.
- Redesign question list for long content:
  - two-level hierarchy: compact metadata row + readable body;
  - long stems use generous line-height and width constraints;
  - options grouped in clear answer blocks;
  - correct answer visually marked but not noisy;
  - explanation/references in secondary panels;
  - missing fields shown as review warnings, not bland “Not detected” text.
- Add lightweight review filters if feasible without backend changes:
  - all; needs review; low confidence; missing answer; missing references.
  If server/client state gets too large for the slice, architect may defer filters and specify them as next iteration.
- Empty state: document parsed but zero questions -> clear error/reparse guidance.

#### `/practice` hub
- Make it a training dashboard, not a dump:
  - document selector with status/count metadata;
  - readiness warning when selected document has low confidence/review items;
  - session preview in compact cards;
  - primary CTA copy like `Start practice` can remain disabled/non-functional if the underlying flow is only preview, but do not fake completed functionality.
- Empty state when no parsed/approved docs exist.

### Required states
- Empty: no documents; no questions; no practice-ready documents.
- Loading/pending: upload/parse in progress in `UploadForm`; avoid duplicate submit.
- Success: parsed document with direct link and next action.
- Error: upload/parse failure with readable message and retry path.
- Review-needed: low confidence, missing answers/options/explanations/references, `needsReview=true`, or non-approved document status.
- Degraded data: show `n/a`/missing fields as explicit warnings instead of pretending all is fine.

### Acceptance criteria
1. The app has a coherent shell/nav and feels like a small product rather than raw debug pages.
2. A user can upload a PDF, see parse state, and jump directly to the parsed document on success.
3. The home page communicates document inventory and parse quality at a glance.
4. The document page makes long questions readable and review priorities obvious within 5 seconds.
5. Confidence/review/missing-data signals are visible without opening debug artifacts.
6. Practice hub clearly communicates what can be practiced and what is only preview.
7. No parser/provider/credential/`.env`/`var/debug/` changes.
8. Existing tests still pass; typecheck passes; build is attempted if viable; lint result is reported honestly, including the existing missing `eslint-plugin-react-hooks` blocker if it persists.

### Verification commands
Use the repo package manager and avoid network/provider calls:
```bash
COREPACK_HOME=/home/node/.cache/corepack pnpm test
COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck
COREPACK_HOME=/home/node/.cache/corepack pnpm build
COREPACK_HOME=/home/node/.cache/corepack pnpm lint
```
Expected note: `pnpm lint` may still fail until `eslint-plugin-react-hooks` is added/fixed; if it fails with that exact dependency error, document it as preexisting and do not bury the result.

### Recommended pipeline / handoff
1. **Human gate:** Alex approves this UI plan.
2. **frontend architect pass (`frontend`)**
   - Produce a concrete UI spec for the three routes, component inventory, information architecture, state matrix, and data-field mapping from current Prisma/lib return shapes.
   - Decide whether filters on `/documents/[id]` are in-slice or next-slice.
   - Keep the implementation path compatible with App Router server components plus small client islands.
3. **React constructor pass (`frontend.react-next`)**
   - Implement the approved spec only.
   - Prefer reusable components and global CSS/design tokens over scattered inline styles.
   - Keep commits atomic and do not touch backend/parser/provider files unless required for typed read-only UI data exposure and explicitly documented.

### Handoff prompt for frontend architect
You are the frontend architect for `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer` on branch `iter/003`. Alex confirmed parsing now works after commit `207bc10 fix: replace document questions on reparse`; the next goal is an MVP-professional UI pass. Do not implement product code. Produce a spec/handoff for `frontend.react-next` covering `/`, `/documents/[id]`, `/practice`, shared shell/components, empty/loading/error/review states, confidence/warning display, navigation, acceptance criteria, and verification. Constraints: Next.js 15 App Router + React 19 + Prisma/SQLite; no OpenRouter for agents; do not touch `.env`, secrets, parser/provider config, or `var/debug/`; avoid backend changes unless a typed UI field is genuinely missing.

## 0. Plan acotado aprobado para el siguiente implementer: reparse idempotente por documento

### Diagnóstico confirmado
- Azure Document Intelligence ya está entrando por el camino correcto en los últimos artefactos: `extractor=azure_document_intelligence`, raw final `succeeded`, canonical poblado y normalized limpio.
- La contaminación visible en la UI no viene del extractor: viene de `persistParsedDocument()` en `lib/documents.ts`.
- Cuando se sube/reparsea el mismo PDF, el `Document` existente se localiza por `sha256` y se actualizan sus metadatos, pero no se eliminan las `Question` antiguas que ya no aparecen en el último payload.
- El `upsert` por `documentId + fingerprint` solo reemplaza las preguntas cuyo fingerprint coincide; cualquier pregunta vieja con fingerprint distinto queda viva, con sus opciones, y la UI mezcla runs anteriores con el último parse limpio.

### Cambios mínimos esperados
1. En `persistParsedDocument()`, dentro de la misma transacción y después de resolver/actualizar/crear el `Document`, hacer que la persistencia represente **un snapshot completo del último parse** para ese `documentId`.
2. Opción recomendada para este slice: borrar todas las preguntas existentes del documento (`tx.question.deleteMany({ where: { documentId: document.id } })`) antes de crear las preguntas del nuevo payload. Las `Option` caen por cascade.
3. Cambiar el loop de preguntas de `upsert` a `create` simple después del borrado, manteniendo `fingerprint`, `sourceOrdinal`, confidence, review flags, references y options igual que ahora.
4. Mantener la operación atómica dentro de `prisma.$transaction`; no dejar un estado intermedio con documento actualizado y preguntas viejas.
5. No tocar schema/migraciones salvo que el implementer descubra una razón real; este fix debe vivir en lógica de persistencia.
6. `persistParseFailure()` puede quedarse fuera del cambio salvo que sea barato limpiar preguntas en fallo. Si se decide limpiarlas, documentarlo explícitamente porque cambia semántica: un fallo de reparse pasaría a ocultar preguntas anteriores. Recomendación para este slice: no tocarlo.

### Tests a añadir/actualizar
- Añadir un test unitario/integración de persistencia para `persistParsedDocument()` que cubra reparse del mismo `sha256`:
  - primer payload: Q1 + Q2;
  - segundo payload con mismo `sha256`: solo Q1 limpio o Q1/Q2 con contenido distinto;
  - assert: el documento final contiene exactamente las preguntas del segundo payload, sin preguntas obsoletas ni opciones antiguas.
- El test debe verificar también que las opciones antiguas no sobreviven tras el reparse.
- Preferencia: test con Prisma/SQLite aislado de test si ya hay patrón; si no lo hay, mock transaccional mínimo o fixture controlada, pero sin depender de Azure real ni de LLM real.
- Si se añade limpieza total, adaptar expectativas existentes que asumieran upsert acumulativo.

### Comandos de verificación
```bash
pnpm test
pnpm typecheck
pnpm lint
# si el entorno Python/uv está operativo y no alarga el pass:
uv --directory parser run pytest
uv --directory parser run ruff check .
```

Smoke manual recomendado después del merge, con aprobación humana para tocar la DB local:
1. Limpiar o aislar la DB local existente.
2. Reparsear el PDF afectado desde la UI Parse.
3. Confirmar que el documento muestra solo el último resultado limpio y que no aparecen Q1/Q2 duplicadas de runs anteriores.

### Política OpenRouter / LLM
- Los agentes y subagentes no deben usar OpenRouter; mantener modelo default/session `openai-codex`.
- El proyecto sí puede usar OpenRouter/LLM si Alex lo activa en `.env`.
- No tocar claves, no forzar provider, no cambiar `.env` ni `.env.example` para este fix salvo necesidad directa y aprobada.
- Los tests de este fix no deben hacer llamadas reales a Azure/OpenRouter/LLM. Cualquier smoke real queda manual y explícito.

### Manejo de DB local existente
- No borrar ni resetear la DB local automáticamente.
- Proponer a Alex una limpieza/reparse controlada del documento afectado solo después de implementar y pasar tests.
- Si se requiere limpiar datos locales, hacerlo con aprobación humana concreta y preferir backup previo o DB de test aislada.

### Handoff para implementer
- Empezar por `lib/documents.ts`, función `persistParsedDocument()`.
- Tratar el nuevo payload como snapshot completo del documento, no como merge incremental.
- Añadir el test de reparse idempotente antes o junto al cambio.
- No tocar `var/debug/` ni `..env.swp`; no commitearlos.
- Mantener `AGENTS.md` como está para el rol activo; no revertirlo en este pass.

## 1. Resumen ejecutivo
Este proyecto ya no debe evolucionar el parser textual MVP como camino principal. El siguiente paso correcto es reconstruir el pipeline de parsing alrededor de contratos explícitos: `extractor adapter -> canonical intermediate model -> segmentation/assembly -> normalization -> confidence/review -> persistence/export`.

La primera implementación seria debe usar Azure Document Intelligence como adapter inicial de extracción por su mejor sustrato de layout/OCR, pero la arquitectura debe mantenerlo intercambiable desde el día 1. El dominio, la segmentación y la normalización no pueden depender del JSON crudo de Azure.

El éxito de esta iteración consiste en dejar una ruta de implementación clara, por fases y con commits atómicos, para reemplazar el parser plano actual por un pipeline modular que produzca preguntas estructuradas con trazabilidad, confianza y cola de revisión.

## Definición de éxito
- Existe una interfaz de extractor swappable y documentada.
- Existe un canonical intermediate model como centro del pipeline.
- Azure DI está planificado como primer adapter serio, no como acoplamiento arquitectónico.
- Segmentación, ensamblado y normalización trabajan sobre el modelo canónico.
- Confidence, review y artefactos de auditoría son parte nativa del flujo.
- OCR queda como capacidad condicional y el LLM como fallback acotado, nunca como parser ciego de documento completo.
- La UI temprana de práctica/review no bloquea el reboot del parser; primero se estabiliza el backend del pipeline.

## 2. Supuestos explícitos
- El repo existente y la branch `iter/003` son la base de trabajo; no se crea proyecto nuevo.
- La base webapp + parser Python sigue siendo válida, pero el parser textual actual pasa a considerarse baseline/legacy.
- Azure Document Intelligence está permitido para el adapter inicial mientras haya crédito disponible, pero no se deben introducir dependencias del dominio a su formato crudo.
- El repositorio ya debe converger a un baseline Python con `uv`, `pyproject.toml`, `ruff` y `pre-commit`; cualquier hueco detectado por el implementer se aborda como preflight explícito.
- PDFs reales y artefactos sensibles del usuario deben mantenerse fuera de git; solo se versionan contratos, fixtures propios y resultados sintéticos/controlados.
- La review UX final es importante, pero en esta iteración queda detrás de la estabilidad del pipeline y no debe empujar frontend prematuro.

## 3. Fases numeradas

### Fase 1. Freeze del baseline y contratos del reboot
- **Objetivo:** congelar el parser actual como referencia y fijar los contratos que gobernarán la reconstrucción.
- **Tareas:**
  - [ ] Catalogar el parser textual actual como `legacy baseline` y documentar claramente qué partes quedan congeladas vs reemplazadas.
  - [ ] Confirmar o completar los contratos base en `docs/contracts` / `docs/DATA_CONTRACT.md` para:
    - extractor adapter
    - canonical intermediate document model
    - normalized question model
    - parse job / artifact metadata
  - [ ] Definir estados del pipeline y nomenclatura de artefactos para debug/auditoría.
  - [ ] Acordar ubicación de artefactos locales ignorados por git (`var/` o equivalente) y política de redacción de logs.
  - [ ] Dejar explícito que review/practice UI quedan downstream y no condicionan esta reconstrucción.
- **Dependencies:** ninguna.
- **Riesgos:**
  - Contratos demasiado vagos, generando improvisación en implementación.
  - Mezclar responsabilidades del adapter con lógica de segmentación.
- **Mitigación:**
  - Tratar contratos como fronteras obligatorias y verificables.
  - Mantener el adapter limitado a extracción + mapping inicial al modelo canónico.
- **Verification/tests:**
  - [ ] Revisión documental de contratos completos y consistentes con `PROJECT_BRIEF.md`, `TASK_CONTRACT.md` y `docs/PARSER_REBOOT_PROPOSAL.md`.
  - [ ] Confirmar que el flujo puede describirse de extremo a extremo sin depender de `PyMuPDF + regex` como núcleo.
- **Done criteria:** contratos y límites del reboot quedan explícitos; el parser legacy queda relegado a baseline/diagnóstico.
- **Commit when done:** `docs: freeze legacy parser baseline and define reboot contracts`

### Fase 2. Canonical intermediate model y parser job envelope
- **Objetivo:** establecer la representación intermedia estable sobre la que vivirán todos los extractores y etapas posteriores.
- **Tareas:**
  - [ ] Diseñar/ajustar el canonical intermediate model para documento/layout con páginas, líneas/bloques, geometría, roles, evidencias y origen del extractor.
  - [ ] Definir el `parse job envelope` con `document diagnostics`, métricas, warnings, confidence inputs y referencias a artefactos crudos.
  - [ ] Separar claramente en contrato qué pertenece a:
    - raw extractor artifact
    - canonical document model
    - normalized questions
  - [ ] Especificar cómo representar continuidad multi-page y page chrome/noise recurrente.
  - [ ] Definir campos mínimos para trazabilidad (`sourcePage`, spans, evidence fragments, extractor name/version).
- **Dependencies:** Fase 1.
- **Riesgos:**
  - Modelo canónico insuficiente para futuros extractores.
  - Modelo demasiado complejo para implementar y testear pronto.
- **Mitigación:**
  - Diseñar un modelo mínimo pero extensible; priorizar geometría, texto, orden y provenance.
  - Evitar reflejar 1:1 el JSON del proveedor.
- **Verification/tests:**
  - [ ] Fixtures/control samples que mapeen raw extractor output -> canonical model.
  - [ ] Validación de que un segundo extractor hipotético podría aterrizar en el mismo modelo sin cambiar segmentación.
- **Done criteria:** el modelo canónico cubre layout, provenance y continuidad suficiente para segmentación/assembly desacoplados.
- **Commit when done:** `docs: define canonical document model and parse job envelope`

### Fase 3. Azure Document Intelligence como adapter inicial swappable
- **Objetivo:** planificar e implementar primero un adapter serio de extracción con Azure DI sin contaminar el dominio.
- **Tareas:**
  - [ ] Definir la interfaz `ExtractorAdapter` con entrada/salida, errores, timeouts y ubicación de artefactos crudos.
  - [ ] Implementar el adapter `azure_document_intelligence` detrás de esa interfaz.
  - [ ] Persistir artefactos crudos y un mapping reproducible hacia el canonical model.
  - [ ] Incorporar `document diagnostics` básicos: disponibilidad de texto, páginas problemáticas, señales OCR, warnings del proveedor.
  - [ ] Asegurar configuración por `.env` sin secretos en repo/logs.
  - [ ] Dejar seam explícito para extractores futuros (`pymupdf`, `ocr_local`, `docling`, etc.).
- **Dependencies:** Fase 2.
- **Riesgos:**
  - Acoplar segmentación o scoring al schema de Azure.
  - Dependencia operativa excesiva del crédito/proveedor.
- **Mitigación:**
  - Forzar que toda etapa posterior reciba solo canonical model.
  - Mantener el adapter delgado y versionar bien los artefactos/mappers.
- **Verification/tests:**
  - [ ] Test/fixture del adapter con respuesta controlada de Azure DI.
  - [ ] Test de mapping Azure raw -> canonical model.
  - [ ] Smoke test con extractor configurable y evidencia de artefactos generados.
- **Done criteria:** Azure DI funciona como primer extractor serio, pero puede retirarse o sustituirse sin rediseñar el pipeline downstream.
- **Commit when done:** `feat: add azure document intelligence extractor adapter`

### Fase 4. Segmentación y assembly sobre el modelo canónico
- **Objetivo:** reconstruir la detección de preguntas como una etapa separada del extractor.
- **Tareas:**
  - [ ] Implementar segmentación de candidatos a pregunta usando orden, geometría, gaps, labels y continuidad multi-page.
  - [ ] Implementar supresión de page chrome/noise recurrente antes o durante segmentación.
  - [ ] Implementar assembly de stem, opciones, answer, explanation y references a partir de evidencias canónicas.
  - [ ] Separar explícitamente `candidate segmentation` de `question assembly` para facilitar debugging.
  - [ ] Registrar warnings cuando un candidato no cierre bien o contenga ruido sospechoso.
- **Dependencies:** Fase 3.
- **Riesgos:**
  - Volver a meter heurísticas del proveedor en esta capa.
  - No resolver bien preguntas partidas entre páginas.
- **Mitigación:**
  - Trabajar solo con primitives del canonical model.
  - Añadir fixtures con continuidad cross-page y ruido recurrente.
- **Verification/tests:**
  - [ ] Tests de segmentación sobre fixtures controlados.
  - [ ] Tests de assembly sobre casos con opciones wrapped, explanation y references.
  - [ ] Comparativa mínima contra baseline legacy para confirmar mejora material.
- **Done criteria:** la detección/ensamblado de preguntas se ejecuta independientemente del extractor raw y produce candidatos auditables.
- **Commit when done:** `feat: add canonical segmentation and question assembly pipeline`

### Fase 5. Normalización, confidence y review queue nativos
- **Objetivo:** convertir candidatos ensamblados en preguntas normalizadas con scoring y rutas claras de revisión.
- **Tareas:**
  - [ ] Definir la etapa de normalización final al modelo de pregunta persistible.
  - [ ] Implementar scoring de confianza basado en evidencia real (completitud, consistencia, contaminación, continuidad), no solo presencia de campos.
  - [ ] Clasificar salidas en estados como `parsed_high_confidence`, `parsed_needs_review` y `parse_failed`.
  - [ ] Persistir razones de confianza/warnings para revisión humana posterior.
  - [ ] Mantener la persistencia preparada para review UI futura, sin forzar aún una experiencia frontend amplia.
- **Dependencies:** Fase 4.
- **Riesgos:**
  - Confidence superficial que genere falsos positivos.
  - Intentar construir review UX antes de estabilizar scoring y datos.
- **Mitigación:**
  - Diseñar confidence como salida explicable por señales concretas.
  - Postergar UI compleja hasta que el pipeline produzca artefactos fiables.
- **Verification/tests:**
  - [ ] Tests de normalización y scoring con fixtures buenos/ambiguos/rotos.
  - [ ] Validar que items de baja confianza conservan trazabilidad suficiente para revisión.
- **Done criteria:** el pipeline produce preguntas normalizadas con confidence reasons y cola de revisión utilizable.
- **Commit when done:** `feat: add normalized question output with confidence and review states`

### Fase 6. OCR condicional y fallback LLM acotado
- **Objetivo:** cubrir el long tail sin convertir OCR/LLM en dependencia indiscriminada.
- **Tareas:**
  - [ ] Definir la política para activar OCR solo cuando los diagnostics indiquen texto insuficiente o mala calidad del text layer.
  - [ ] Diseñar e implementar un seam `ocr_adapter` condicional, intercambiable y con límites operativos claros.
  - [ ] Insertar la etapa opcional `llm_normalization` **después de candidate assembly y antes de final normalization/persistence** para limpiar/estructurar bloques ya segmentados, nunca el documento completo.
  - [ ] Mantener el LLM apagado por defecto salvo candidatos rescatables con señales claras de contaminación/ambigüedad (`answer/reference noise`, chrome residual, confidence baja pero recuperable).
  - [ ] Adoptar un schema JSON estricto y pequeño para la fase (`question_text`, `options`, `correct_answers`, `explanation`, `references`, `review_flags`) y rechazar campos desconocidos.
  - [ ] Versionar prompt + schema + flags cerrados y conservar trazabilidad del bloque de entrada y del artefacto generado.
  - [ ] Tratar `multiple questions suspected` como flag de revisión en v1, no como salida multi-record automática salvo futura evidencia fuerte en muestras reales.
  - [ ] Prohibir explícitamente parseo ciego de documento completo con LLM.
  - [ ] Documentar esta integración acotada en `docs/LLM_NORMALIZATION_PLAN.md` y mantenerla como contrato previo a cualquier implementación.
- **Dependencies:** Fase 5.
- **Riesgos:**
  - Coste/latencia se disparan por uso indiscriminado.
  - Hallucination o contaminación del output normalizado.
  - Que el LLM oculte defectos reales de segmentación si se le permite reparar demasiado.
- **Mitigación:**
  - Gating estricto por confidence y diagnostics.
  - Retry acotado, validación y derivación a review en caso de duda.
  - Mantener 1 candidato ensamblado -> 1 objeto JSON en v1 para no tapar bugs upstream.
- **Verification/tests:**
  - [ ] Casos de activación/no activación de OCR según diagnostics.
  - [ ] Casos de fallback LLM validados contra schema y con rechazo de output inválido.
  - [ ] Fixtures para bloques con question merge, answer contamination, references/noise y cleanup exitoso sin invención.
  - [ ] Validar que un output JSON válido pero sospechoso todavía pueda caer en `needs_review` por flags/confidence.
- **Done criteria:** OCR y LLM quedan integrados como extensiones controladas, con prompt/schema versionados, validación estricta y rol limitado a limpieza estructurada de candidatos ya segmentados.
- **Commit when done:** `feat: add conditional ocr path and bounded llm normalization fallback`

### Fase 7. Integración final, verificaciones y UX de revisión mínima posterior
- **Objetivo:** cerrar el reboot del parser con verificaciones reproducibles y una base suficiente para la review UX posterior.
- **Tareas:**
  - [ ] Conectar pipeline modular con persistencia/artefactos existentes y comandos de ejecución reproducibles.
  - [ ] Ejecutar lint, typecheck, tests y smoke tests end-to-end con extractor configurable.
  - [ ] Documentar runbook de ingestión, artefactos, flags de revisión y límites legales.
  - [ ] Definir el backlog inmediato para review UI mínima sobre resultados ya estabilizados.
  - [ ] Confirmar explícitamente que práctica/frontend más ambicioso queda fuera de este reboot.
- **Dependencies:** Fases 1 a 6.
- **Riesgos:**
  - Querer cerrar también la UX completa de estudio en la misma iteración.
  - Falta de evidencia reproducible de mejora frente al baseline.
- **Mitigación:**
  - Mantener el objetivo centrado en pipeline y auditoría.
  - Exigir smoke test y fixtures versionables/controlados.
- **Verification/tests:**
  - [ ] `pnpm lint`
  - [ ] `pnpm typecheck`
  - [ ] `pnpm test`
  - [ ] `uv --directory parser run pytest`
  - [ ] `uv --directory parser run ruff check .`
  - [ ] `uv --directory parser run ruff format --check .`
  - [ ] `uv --directory parser run pre-commit run --all-files`
  - [ ] Smoke test de ingestión con extractor configurable y generación de artefactos.
- **Done criteria:** el reboot deja un pipeline modular verificable, trazable y listo para human gate antes de expandir review UX.
- **Commit when done:** `docs: finalize modular parser reboot handoff and verification gates`

## 4. Riesgos transversales
- **Técnicos:** diseñar un canonical model demasiado pobre o demasiado acoplado al proveedor; dificultad en continuidad multi-page; ruido recurrente de page chrome; scoring de confianza insuficiente.
- **Operativos:** crédito/disponibilidad de Azure DI; variabilidad de PDFs reales; ausencia de fixtures privados suficientes para validar cobertura.
- **Datos/legal:** fuga de contenido sensible o de terceros en logs/artefactos; versionado accidental de PDFs reales; uso de cloud sin separación clara de datos.
- **Arquitectura:** introducir frontend/review/practice antes de estabilizar el backend modular; reabrir el camino legacy de regex sobre texto plano.
- **Mitigaciones globales:**
  - Forzar contratos y boundaries por fases.
  - Mantener artefactos locales fuera de git y con política de redacción.
  - Exigir comparativas y smoke tests sobre extractor configurable.
  - Mantener Azure como adapter, no como dominio.
  - Tratar OCR y LLM como extensiones activadas por signals, nunca por defecto ciego.

## 5. Decision log (human gate)
- **Decisión pendiente:** confirmar Azure Document Intelligence como primer adapter de implementación real.
  - **Recomendación:** sí.
  - **Trade-offs:** acelera muchísimo el sustrato de extracción/layout, pero introduce coste y dependencia operativa; la arquitectura propuesta ya mitiga el lock-in al encapsularlo como adapter.
- **Decisión pendiente:** nivel de inversión inmediata en OCR local dentro de esta iteración.
  - **Recomendación:** dejar OCR como fase posterior y condicional, no como requisito para el primer corte del reboot.
  - **Trade-offs:** reduce complejidad y tiempo-to-value, pero algunos PDFs escaneados seguirán yendo a `needs_review` o a backlog temprano.
- **Decisión pendiente:** habilitar fallback LLM en esta misma iteración o diferirlo tras estabilizar segmentación determinista.
  - **Recomendación:** sí al seam y al contrato ahora; no a la invocación real hasta fijar prompt/schema/gating y medir samples reales. Integrarlo como `llm_normalization` acotado sobre bloques ya segmentados, no como parser general.
  - **Trade-offs:** adelantar la llamada real puede acelerar rescate de casos ambiguos, pero también puede ocultar defectos estructurales si entra demasiado pronto o si se le permite reparar bloques mezclados en exceso.
- **Decisión pendiente:** alcance de la review UX dentro del reboot.
  - **Recomendación:** limitarse a soporte de datos/estados/artefactos para review y dejar la UI más rica para un siguiente paso controlado.
  - **Trade-offs:** reduce valor visible inmediato, pero evita quemar tiempo de frontend sobre datos todavía inestables.
- **Decisión pendiente:** política de benchmark frente al parser legacy.
  - **Recomendación:** mantener comparativa mínima solo para evidenciar mejora material y luego tratar el parser legacy como baseline congelado, no como rama viva.
  - **Trade-offs:** añade un poco de trabajo de medición, pero evita discusiones subjetivas sobre si el reboot mejora de verdad.

## 6. Execution order summary
1. Congelar el parser textual actual como baseline y cerrar contratos del reboot.
2. Definir/ajustar el canonical intermediate model y el parse job envelope.
3. Implementar `ExtractorAdapter` y aterrizar Azure DI al modelo canónico.
4. Construir segmentación y assembly exclusivamente sobre el modelo canónico.
5. Añadir normalización final, confidence reasons y review queue.
6. Incorporar OCR condicional y `llm_normalization` acotado solo detrás de signals claros, con schema/prompt versionados y salida JSON estricta.
   - Siguiente slice planificado: conectar proveedor real OpenRouter detrás del seam existente, mover carga de configuración a **Pydantic Settings** desde `.env` / `.env.example`, validar el JSON estrictamente contra el schema versionado y persistir artifacts request/response redactados según `docs/OPENROUTER_PROVIDER_PLAN.md`.
7. Ejecutar verificaciones reproducibles, documentar runbook y preparar el human gate antes de cualquier expansión fuerte de UI.