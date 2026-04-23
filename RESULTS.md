# RESULTS.md

## Resumen de entrega
Se endureció el MVP de ingestión textual para que un PDF real con preguntas incompletas no rompa el upload. La API ahora tolera `options: []` en preguntas reviewables, mejora algo la detección de opciones inline/flattened, genera dumps JSON de debug y deja registros `parse_failed` con contexto útil cuando el parser o el payload fallan.

## Cambios realizados
- `lib/contracts.ts`: se relajó el contrato TS para aceptar preguntas reviewables sin opciones detectadas.
- `parser/components/normalizer/src/parser_normalizer/questions.py`: se mejoraron heurísticas para opciones inline/flattened y `Answer:` inline; además se mantiene baja confianza y warning explícito cuando faltan opciones.
- `lib/parser.ts`: se añadió `ParserExecutionError` con detalles estructurados para errores de ejecución, JSON inválido o payload inválido.
- `app/api/documents/upload/route.ts`: el upload ahora devuelve errores 422 más útiles, escribe dumps en `var/debug/` tanto en éxito como en fallo y persiste un `Document` en `parse_failed` cuando no se puede completar la parseada.
- `lib/documents.ts`: nuevo helper para persistir fallos de parseo sin provocar 500 opacos.
- Tests ajustados en `tests/contracts.test.ts` y `parser/tests/test_normalizer.py`.

## Diagnóstico del fallo
- El punto frágil del pipeline estaba en Node→Python→Zod: el normalizador Python devolvía muchas preguntas con `options=[]` cuando el PDF aplanaba opciones en la misma línea o las dejaba poco separadas; después el contrato TS temprano rechazaba esas preguntas y el upload terminaba en error.
- Además, cuando el parser devolvía algo inválido o fallaba, la API no devolvía suficiente diagnóstico operativo.

## Evidencias de verificación
- `./node_modules/.bin/vitest run` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `./node_modules/.bin/eslint .` → FAIL por entorno: falta `eslint-plugin-react-hooks` en la instalación actual.
- `pnpm test|typecheck|lint` → no ejecutables aquí por problema de Corepack (`/usr/local/share/corepack/v1` no escribible).
- Parser-side pytest/ruff no verificables en esta sesión: el `.venv` del parser apunta a un runtime Python 3.12/`uv` ausente (`/home/pi/.local/share/uv/...`).

## Pendientes / limitaciones
- La heurística sigue siendo MVP: mejora casos inline razonables, pero no cubre layouts arbitrarios ni OCR.
- No pude re-ejecutar el smoke test real AZ-104 en este entorno por la rotura local del runtime Python 3.12.
- La UI sigue sin flujo de edición manual; ahora al menos la ingestión no se cae y el material fallido/reviewable queda visible o diagnosticable.

## Recomendaciones siguientes
- Reparar la instalación local de `uv`/Python 3.12 y rerunear `pytest`, `ruff` y una ingestión real de AZ-104.
- Añadir fixture controlado que reproduzca más variantes de opciones flattenizadas.
- Implementar revisión/edición manual para promover preguntas `needs_review` a `approved`.

## Resumen git
- Branch: `iter/001`
- Rollback/review hint: revisar el commit de hardening parser/upload de esta tarea como unidad atómica.
