# RESULTS.md

## Resumen de entrega
Se completó la siguiente fase lógica del reboot modular: el pipeline ahora genera scoring explícito y trazable de confidence, persiste reasons/señales en `ParseJob` y `normalized_questions`, y formaliza la decisión final `completed|needs_review|failed` sin romper el payload downstream actual.

## Cambios realizados
- `parser/components/normalizer/src/parser_normalizer/scoring.py`
  - nueva capa separada de scoring para evaluar stem, opciones, final answer, explicación, referencias y evidencia multi-block
  - devuelve score, reasons explícitas y flag `needs_review`, además de la decisión agregada del documento
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - delega el cálculo de confidence al módulo de scoring
  - añade `confidence_reasons` por pregunta y `decision` agregada del documento normalizado
- `parser/components/contracts/src/parser_contracts/models.py`
  - incorpora `ConfidenceReason` y `ParseDecision`
  - amplía `ParsedQuestion` con `confidence_reasons` y `ParsedDocument` con `decision`
- `parser/components/contracts/src/parser_contracts/reboot.py`
  - amplía `ParseJob` con `confidence` y `decision` para trazabilidad explícita del estado final
- `parser/components/contracts/src/parser_contracts/__init__.py`
  - reexporta los nuevos contratos sin romper imports existentes
- `parser/bases/cli/src/parser_cli/parse_job.py`
  - usa la `decision` normalizada para resolver el estado final del parse
  - persiste `confidence`/`decision` en `parse_job.json`
  - expone `confidenceReasons` por pregunta y metadata agregada de confidence/decision en el payload CLI
  - añade `decision` al artifact `normalized_questions.json`
- `lib/contracts.ts` y `lib/parser-backbone.ts`
  - reflejan los nuevos campos opcionales en los contratos TS/Zod manteniendo compatibilidad con el consumidor actual
- `parser/tests/test_parse_job_persistence.py`
  - cubre persistencia de `confidence`/`decision` y un caso explícito de `needs_review`
- `parser/tests/test_canonical_pipeline.py`
  - cubre reasons por pregunta y decisión `failed` cuando no se normaliza ninguna pregunta
- `parser/tests/test_cli_pipeline.py`
  - verifica reasons de confidence y metadata agregada en la salida CLI
- `tests/contracts.test.ts` y `tests/parser-backbone.test.ts`
  - validan los nuevos campos opcionales en los contratos TS
- `STATUS.md`
  - actualizado al cierre de esta pasada

## Verificación ejecutada
- `/home/node/.local/bin/uv --directory parser run pytest tests/test_parse_job_persistence.py tests/test_canonical_pipeline.py tests/test_cli_pipeline.py tests/test_normalizer.py tests/test_extractor_selector.py tests/test_reboot_contracts.py tests/test_azure_document_intelligence_adapter.py` → OK
- `/home/node/.local/bin/uv --directory parser run ruff check .` → OK
- `/home/node/.local/bin/uv --directory parser run ruff format bases/cli/src/parser_cli/parse_job.py components/normalizer/src/parser_normalizer/scoring.py tests/test_canonical_pipeline.py` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK

## Riesgos / limitaciones abiertas
- La llamada real end-to-end a Azure DI sigue sin verificarse en este entorno por falta de credenciales/recurso; la integración quedó validada por fixtures/tests y seam de configuración, no por ejecución remota real.
- El scoring sigue siendo heurístico aunque ahora es explícito y auditable; PDFs con fragmentación severa, respuestas no estándar o chrome menos repetitivo pueden seguir empujando casos buenos a `needs_review` o viceversa.
- El parser legacy de texto plano no se ha migrado todavía a este mismo scoring explícito; sigue como baseline congelado y seleccionable.
- Hay un directorio `var/test-pdfs` preexistente con ownership `root`; no afectó a esta pasada, pero impide limpieza local sin permisos elevados.

## Siguiente paso exacto
1. Endurecer segmentación/assembly para stems/opciones muy fragmentados y continuidad multi-page más agresiva.
2. Afinar scoring con señales adicionales de consistencia entre answer/options/explanation usando fixtures ambiguos y rotos.
3. Ejecutar smoke real con Azure DI cuando haya credenciales/recurso para contrastar las reasons generadas contra documentos reales.

## Resumen git
- Branch: `iter/003`
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - commits de esta pasada previstos: `feat: add explicit parse confidence scoring`, `docs: record confidence scoring phase results`
