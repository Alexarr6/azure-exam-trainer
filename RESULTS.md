# RESULTS.md

## Resumen de entrega
Se corrigió la persistencia de reparses del mismo PDF: `persistParsedDocument()` ahora trata cada payload como snapshot completo del documento. Si el `Document` ya existe por `sha256`, actualiza sus metadatos y reemplaza transaccionalmente todas sus preguntas/opciones por las del último parse, evitando que la UI mezcle preguntas antiguas contaminadas con el resultado limpio más reciente.

## Cambios realizados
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

## Verificación ejecutada
- `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅
  - 3 test files passed
  - 7 tests passed
- `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅
- `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` ⚠️
  - falla por dependencia preexistente faltante: `eslint-plugin-react-hooks`
  - el plugin lo referencia `eslint-config-next/core-web-vitals`
  - no parece causado por este slice

## Riesgos / limitaciones abiertas
- El cambio borra/recrea preguntas del documento en cada reparse exitoso. Eso es intencional para snapshot completo, pero también implica que cualquier estado asociado a preguntas antiguas desaparece con el reparse.
- No se limpió ni reseteó la DB local existente; requiere aprobación humana explícita.
- No se hizo smoke manual en UI Parse; queda como siguiente paso controlado.

## Siguiente paso exacto
1. Pedir aprobación a Alex para una limpieza/reparse controlada del documento afectado en DB local.
2. Reparsear el PDF afectado desde UI Parse.
3. Confirmar que la pantalla muestra solo el último resultado limpio, sin preguntas/opciones de runs previos.
4. En un slice separado, instalar/corregir `eslint-plugin-react-hooks` si se quiere dejar `pnpm lint` verde.

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - pendiente de crear al cierre de este pass
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - rollback recomendado al commit inmediatamente anterior a los commits de este pass
