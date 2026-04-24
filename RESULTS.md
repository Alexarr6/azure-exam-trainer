# RESULTS.md

## Resumen de entrega
Se completó el pass de implementación real del proveedor LLM: el parser ahora carga configuración compartida mediante **Pydantic Settings**, usa OpenRouter detrás del seam existente de `llm_normalization`, valida estrictamente el JSON contra el schema versionado actual, persiste artifacts redactados y conserva el fallback determinista cuando el provider está deshabilitado o falla.

## Cambios realizados
- `parser/components/config/src/parser_config/{__init__.py,settings.py}`
  - nueva capa central `ParserSettings`
  - carga desde `.env` del repo
  - aliases `.env.example`-compatibles para OpenRouter y Azure DI
  - helpers de secretos redactados / fail-fast para OpenRouter
- `parser/components/extractor/src/parser_extractor/selector.py`
  - extractor runtime derivado desde `ParserSettings`
  - Azure DI deja de depender de `os.getenv` directo
- `parser/components/normalizer/src/parser_normalizer/openrouter_provider.py`
  - cliente/provider real de OpenRouter con retry acotado para 429/5xx/network/invalid JSON
  - parseo de respuesta y validación estricta con `LlmNormalizedQuestion`
- `parser/components/normalizer/src/parser_normalizer/llm_normalization.py`
  - reemplaza el stub por ejecución real gated
  - mapea fallos a estados/razones explícitas sin romper el pipeline
  - redacta y persiste `llm_request` / `llm_response` / `llm_failure`
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - aplica salidas válidas del LLM al payload downstream actual
  - re-scorea preguntas limpiadas y mantiene review flags cuando corresponde
- `parser/bases/cli/src/parser_cli/{main.py,parse_job.py}`
  - CLI ahora arranca con settings tipados
  - fail-fast si OpenRouter está habilitado sin API key
  - indexa artifacts LLM dentro del `ParseJob`
- `parser/components/contracts/src/parser_contracts/reboot.py`
  - amplía contract metadata para artifacts LLM por stage/top-level
- `parser/tests/test_settings.py`
  - cobertura de defaults, validación de bounds, aliases de env y redacción de secretos
- `parser/tests/test_llm_normalization.py`
  - cobertura de provider success/retry, invalid JSON, artifact redaction y aplicación efectiva del output LLM
- `parser/tests/test_parse_job_persistence.py`, `parser/tests/test_cli_pipeline.py`, `parser/tests/test_extractor_selector.py`
  - cobertura de fail-fast config, indexing de artifacts y config compartida para Azure
- `parser/pyproject.toml`, `parser/uv.lock`
  - añade `pydantic-settings`
- `.env.example`, `docs/DATA_CONTRACT.md`, `lib/contracts.ts`, `lib/parser-backbone.ts`
  - sincronización documental y de contratos con settings + artifacts LLM

## Verificación ejecutada
- `/home/node/.local/bin/uv --directory parser sync` → OK
- `cd parser && .venv/bin/ruff check .` → OK
- `cd parser && .venv/bin/ruff format --check .` → OK
- `cd parser && .venv/bin/pytest tests/test_settings.py tests/test_llm_normalization.py tests/test_parse_job_persistence.py tests/test_cli_pipeline.py tests/test_azure_document_intelligence_adapter.py tests/test_extractor_selector.py` → OK (`26 passed`)
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK
- `./node_modules/.bin/tsc --noEmit` → OK

## Riesgos / limitaciones abiertas
- No se pudo validar un request real contra OpenRouter ni Azure DI porque esta sesión no debe usar secrets reales del usuario; la cobertura quedó en tests/fixtures/stubs.
- El endpoint usado es `chat/completions`; si OpenRouter cambia shape/respuesta para el modelo elegido, puede requerir pequeño ajuste de parsing.
- La calibración de gating/review sigue basada en heurística + fixtures; conviene medirla con muestras reales antes de habilitar el stage por defecto.
- `var/test-pdfs/az_104.pdf` aparece como untracked root-owned en el repo y no pudo limpiarse localmente por permisos; no se incluyó en los cambios.

## Siguiente paso exacto
1. Poblar `.env` real con `OPENROUTER_API_KEY`, `AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT` y `AZURE_DOCUMENT_INTELLIGENCE_API_KEY`.
2. Ejecutar un parse job real end-to-end y revisar `var/parser/<job-id>/llm_normalization.*.redacted.json`.
3. Ajustar gating/confidence flags según muestras reales antes de decidir si se habilita el provider en entornos no locales.

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - `HEAD feat: wire openrouter llm normalization via pydantic settings`
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - rollback recomendado al commit inmediatamente anterior a este HEAD
