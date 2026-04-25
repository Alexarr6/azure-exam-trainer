# RESULTS.md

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
