- State: DONE
- Current phase: Reparse idempotente por documento implementado como snapshot completo
- Last update: 2026-04-25 12:59 UTC

## Progress log
- [x] Confirmado que los últimos artefactos ya usan Azure Document Intelligence correctamente: raw final `succeeded`, canonical poblado y normalized limpio.
- [x] Confirmado que la contaminación visible en UI venía de persistencia: `persistParsedDocument()` actualizaba el `Document` existente por `sha256` pero no eliminaba `Question`/`Option` antiguas que ya no estaban en el último payload.
- [x] Implementado snapshot completo en `persistParsedDocument()`: dentro de la misma transacción, tras resolver/crear/actualizar el `Document`, se eliminan opciones y preguntas existentes de ese documento antes de insertar las preguntas del payload nuevo.
- [x] Cambiado el loop de persistencia de preguntas de `upsert` incremental a `create` tras limpieza transaccional.
- [x] Añadido test de regresión con mismo `sha256` parseado dos veces; verifica que el documento conserva el mismo id, contiene solo las preguntas del segundo payload y no sobreviven opciones antiguas.
- [x] No se tocaron `.env`, claves, OpenRouter/provider, DB local existente, `var/debug/` ni `..env.swp`.

## Verification
- [x] `COREPACK_HOME=/home/node/.cache/corepack pnpm test` ✅ — 3 files, 7 tests passed.
- [x] `COREPACK_HOME=/home/node/.cache/corepack pnpm typecheck` ✅.
- [!] `COREPACK_HOME=/home/node/.cache/corepack pnpm lint` falla por dependencia preexistente faltante: `eslint-plugin-react-hooks`, referenciada desde `eslint-config-next/core-web-vitals`. No parece causado por este slice.

## Blockers
- Ninguno para el cambio de persistencia.

## Pending approvals
- Antes de limpiar/resetear la DB local existente o borrar datos del documento afectado, pedir aprobación humana explícita.

## Next steps
1. Con aprobación de Alex, hacer limpieza/reparse controlado de la DB local/documento afectado y validar UI Parse.
2. Corregir la dependencia de lint (`eslint-plugin-react-hooks`) en un slice separado si Alex quiere dejar `pnpm lint` verde.
