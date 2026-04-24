# RESULTS.md

## Resumen de entrega
Se completó la siguiente fase lógica del reboot modular: el extractor activo ya es configurable de forma segura, el flujo CLI ejecutable ya usa el extractor seleccionado y el parser ahora puede segmentar/ensamblar una primera versión de preguntas directamente desde `CanonicalDocument` sin romper el payload downstream actual.

## Cambios realizados
- `parser/components/extractor/src/parser_extractor/selector.py`
  - nuevo selector/config runtime del extractor activo
  - whitelist explícita de extractores soportados
  - validación de configuración Azure antes de instanciar el adapter remoto
- `parser/components/extractor/src/parser_extractor/__init__.py`
  - exporta selector, config y errores asociados
- `parser/bases/cli/src/parser_cli/main.py`
  - conecta el extractor configurado al flujo real del CLI
  - añade soporte de `--extractor=<name>` además de config por entorno
  - mantiene el JSON downstream compatible para la app actual
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - nueva primera capa de segmentación de candidatos desde `CanonicalDocument`
  - assembly inicial de stem, opciones, final answer, explanation, references y topic
  - supresión básica de page chrome y warnings compatibles con métricas actuales
- `parser/components/normalizer/src/parser_normalizer/__init__.py`
  - exporta `normalize_canonical_document`
- `parser/tests/test_extractor_selector.py`
  - tests del selector configurable y validación segura de config Azure
- `parser/tests/test_canonical_pipeline.py`
  - tests de segmentación/assembly sobre `CanonicalDocument`
  - cobertura de wrapped options y filtrado básico de chrome
- `parser/tests/test_cli_pipeline.py`
  - test del flujo CLI conectado usando extractor configurado y payload downstream compatible
- `.env.example`
  - añade `PARSER_ACTIVE_EXTRACTOR` y `PARSER_OUTPUT_ROOT` como configuración explícita y segura
- `STATUS.md`
  - actualizado al cierre de esta fase

## Verificación ejecutada
- `/home/node/.local/bin/uv --directory parser run pytest tests/test_extractor_selector.py tests/test_canonical_pipeline.py tests/test_cli_pipeline.py tests/test_normalizer.py tests/test_reboot_contracts.py tests/test_azure_document_intelligence_adapter.py` → OK
- `/home/node/.local/bin/uv --directory parser run ruff check .` → OK
- `/home/node/.local/bin/uv --directory parser run ruff format --check bases/cli/src/parser_cli/main.py components/extractor/src/parser_extractor/__init__.py components/extractor/src/parser_extractor/selector.py components/normalizer/src/parser_normalizer/__init__.py components/normalizer/src/parser_normalizer/canonical_pipeline.py tests/test_extractor_selector.py tests/test_canonical_pipeline.py tests/test_cli_pipeline.py` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK

## Riesgos / limitaciones abiertas
- La llamada real end-to-end a Azure DI sigue sin verificarse en este entorno por falta de credenciales/recurso; la integración quedó validada por seam/config/tests, no por ejecución real remota.
- La segmentación inicial todavía es heurística y no resuelve bien continuidad multi-page compleja, chrome repetido más sutil ni stems/opciones muy fragmentados.
- El flujo CLI aún no persiste `normalized_questions` ni compone un `ParseJob` completo al final del pipeline; hoy la trazabilidad persistida sigue concentrada en extracción/canonicalización.
- El baseline legacy sigue disponible, pero la salida ya pasa por la nueva capa canónica; conviene hacer comparativa más amplia con PDFs reales antes de asumir paridad funcional.

## Siguiente paso exacto
1. Persistir artifact `normalized_questions` y envelope final de `ParseJob` al cerrar el flujo conectado.
2. Mejorar segmentación/assembly con continuidad multi-page, ruido recurrente y agrupación de opciones más robusta.
3. Empezar scoring de confidence/review basado en señales explícitas del candidate assembly.

## Resumen git
- Branch: `iter/003`
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - revisar o revertir desde los commits de esta fase (`feat: add configurable extractor selection`, `feat: add canonical segmentation pipeline`) una vez creados
