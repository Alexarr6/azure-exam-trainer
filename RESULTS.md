# RESULTS.md

## Resumen de entrega
Se completó la siguiente fase lógica del reboot modular: el flujo CLI ya persiste end-to-end el `ParseJob` final con artifacts útiles (incluyendo `normalized_questions`), mantiene compatibilidad con el payload downstream actual y refuerza la segmentación inicial para continuaciones multi-page razonables y supresión de chrome recurrente.

## Cambios realizados
- `parser/bases/cli/src/parser_cli/main.py`
  - ahora calcula `document_sha256`, genera `job_id`, ejecuta el extractor configurado dentro del flujo real y persiste el cierre del parse job antes de emitir JSON
  - mantiene el payload downstream compatible y añade `parseJob` como metadata extra no disruptiva para trazabilidad
- `parser/bases/cli/src/parser_cli/parse_job.py`
  - nuevo orquestador de persistencia del parse run
  - compone el `ParseJob` final, normaliza warnings, garantiza artifacts coherentes y escribe `parse_job.json` + `normalized_questions.json`
  - asegura también `canonical_document.json` cuando el extractor activo no lo había persistido por sí mismo
- `parser/components/contracts/src/parser_contracts/reboot.py`
  - actualiza la interfaz del extractor para aceptar `job_id` opcional sin acoplar downstream al proveedor
- `parser/components/extractor/src/parser_extractor/legacy_adapter.py`
  - adapta la firma del baseline legacy al nuevo contrato sin cambiar su rol ni comportamiento base
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - añade detección de chrome recurrente entre páginas basada en texto repetido en bordes/header/footer
  - amplía filtrado de ruido fino frecuente (`Most Voted`, `Selected Answer`, etc.)
  - mejora el join de fragmentos wrap/multi-page con continuidad razonable para stems y opciones
- `parser/tests/test_parse_job_persistence.py`
  - nueva cobertura para persistencia del `ParseJob`, artifacts finales y `normalized_questions`
- `parser/tests/test_canonical_pipeline.py`
  - añade caso multi-page con chrome recurrente y wrapped fragments
- `parser/tests/test_cli_pipeline.py`
  - verifica el flujo CLI real con persistencia final de artifacts y `parse_job.json`
- `STATUS.md`
  - actualizado al cierre de esta pasada

## Verificación ejecutada
- `/home/node/.local/bin/uv --directory parser run pytest tests/test_parse_job_persistence.py tests/test_canonical_pipeline.py tests/test_cli_pipeline.py tests/test_extractor_selector.py tests/test_normalizer.py tests/test_reboot_contracts.py tests/test_azure_document_intelligence_adapter.py` → OK
- `/home/node/.local/bin/uv --directory parser run ruff check .` → OK
- `/home/node/.local/bin/uv --directory parser run ruff format bases/cli/src/parser_cli/main.py bases/cli/src/parser_cli/parse_job.py components/contracts/src/parser_contracts/reboot.py components/extractor/src/parser_extractor/legacy_adapter.py components/normalizer/src/parser_normalizer/canonical_pipeline.py tests/test_parse_job_persistence.py tests/test_canonical_pipeline.py tests/test_cli_pipeline.py` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK

## Riesgos / limitaciones abiertas
- La llamada real end-to-end a Azure DI sigue sin verificarse en este entorno por falta de credenciales/recurso; la integración quedó validada por fixtures/tests y seam de configuración, no por ejecución remota real.
- La segmentación mejoró, pero sigue siendo heurística: continuidad multi-page más compleja, chrome no repetitivo o fragmentación severa todavía pueden degradar assembly/confidence.
- `parseJob` se persiste como envelope final y se expone además como metadata extra en la salida CLI, pero el contrato app-facing estricto sigue siendo el payload downstream actual; si se quiere consumir `parseJob` desde frontend/backend habrá que formalizar esa lectura en una fase posterior.
- Hay un directorio `var/test-pdfs` preexistente con ownership `root`; no afectó a esta pasada, pero impide limpieza local sin permisos elevados.

## Siguiente paso exacto
1. Añadir scoring/reasons de confidence más explícitos dentro del `ParseJob`/normalized output para separar mejor `completed` vs `needs_review` por señales concretas.
2. Endurecer segmentación/assembly para stems/opciones muy fragmentados y chrome menos repetitivo.
3. Ejecutar smoke real con Azure DI cuando haya credenciales/recurso para validar artifacts remotos y warnings reales del proveedor.

## Resumen git
- Branch: `iter/003`
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - revisar o revertir desde los commits de esta fase una vez creados (`feat: persist parse job artifacts`, `feat: improve canonical segmentation heuristics`)
