# RESULTS.md

## Resumen de entrega
Se completó la siguiente fase acordada de Fase 6: el pipeline ahora materializa `llm_normalization` como seam/runtime stage opcional entre candidate assembly y final normalization, con schema estricto versionado, prompt versionado, gating + failure handling en `ParseJob`, fixtures/tests y sin conectar todavía ningún proveedor real.

## Cambios realizados
- `parser/components/normalizer/src/parser_normalizer/llm_normalization.py`
  - nuevo seam runtime para `llm_normalization`
  - define versiones `stage/schema/prompt`
  - aplica gating por candidato y registra estados `skipped | pending | failed | completed`
  - deja el stage en `pending` cuando un candidato sería elegible pero no hay proveedor activo/configurado
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - inserta el stage opcional entre assembly y normalization final
  - conserva el output determinista actual cuando el stage se omite o queda pendiente
  - añade reasons de review cuando hay candidatos elegibles pendientes/fallidos
- `parser/components/contracts/src/parser_contracts/models.py`
  - incorpora el schema estricto `LlmNormalizedQuestion` / `LlmNormalizedOption` con `extra="forbid"`
  - mantiene el shape mínimo acordado: `question_text`, `options`, `correct_answers`, `explanation`, `references`, `review_flags`
- `parser/components/contracts/src/parser_contracts/reboot.py` y `lib/parser-backbone.ts`
  - amplían el `ParseJob` con metadata explícita del stage `llm_normalization`
  - registran estado y razón por candidato sin romper el contrato downstream vigente
- `lib/contracts.ts`
  - añade el schema Zod estricto equivalente para la salida LLM y el metadata opcional del stage
- `parser/prompts/llm_normalization/2026-04-24.v1.txt`
  - prompt template en inglés, versionado, con limpieza de ruido, anti-invention, JSON-only y ejemplos de single noisy, answer contamination y mixed-question candidate
- `parser/tests/fixtures/llm_normalization/*.json`
  - fixtures versionados para noisy single-question, answer contamination y mixed-question candidate con `multiple_questions_suspected`
- `parser/tests/test_llm_normalization.py`
  - valida schema estricto, prompt artifact y gating/runtime behavior sin proveedor real
- `parser/tests/test_parse_job_persistence.py`, `parser/tests/test_reboot_contracts.py`, `tests/contracts.test.ts`, `tests/parser-backbone.test.ts`
  - cubren persistence del stage, contratos Python/TS y rechazo de campos desconocidos
- `docs/DATA_CONTRACT.md`
  - documenta el punto de integración, estados del stage y política de fallback sin proveedor
- `STATUS.md`
  - actualizado al cierre de esta pasada

## Verificación ejecutada
- `/home/node/.local/bin/uv --directory parser run pytest tests/test_llm_normalization.py tests/test_parse_job_persistence.py tests/test_reboot_contracts.py tests/test_canonical_pipeline.py` → OK
- `/home/node/.local/bin/uv --directory parser run ruff check .` → OK
- `/home/node/.local/bin/uv --directory parser run ruff format bases/cli/src/parser_cli/parse_job.py components/contracts/src/parser_contracts/__init__.py components/contracts/src/parser_contracts/models.py components/contracts/src/parser_contracts/reboot.py components/normalizer/src/parser_normalizer/canonical_pipeline.py components/normalizer/src/parser_normalizer/llm_normalization.py components/normalizer/src/parser_normalizer/questions.py tests/test_llm_normalization.py tests/test_parse_job_persistence.py tests/test_reboot_contracts.py` → OK
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `pnpm ...` vía Corepack no se pudo usar localmente por permisos de cache en `/usr/local/share/corepack/v1`; se sustituyó por binarios locales del repo (`./node_modules/.bin/...`) sin perder cobertura de verificación

## Riesgos / limitaciones abiertas
- No hay proveedor real conectado todavía, así que el stage sólo puede quedar `skipped` o `pending` en uso normal; `failed/completed` quedan preparados contractualmente para la integración futura.
- El gating actual es heurístico y conservador; con muestras reales puede requerir ajuste para evitar mandar demasiados candidatos a `pending`/review.
- `ParsedDocument.llm_normalization` quedó tipado de forma ligera para evitar acoplamiento circular entre contratos del pipeline y envelope del parse job; si más adelante crece el metadata, convendrá endurecer ese tipado.
- La detección de mixed questions sigue siendo de v1: marca review con `multiple_questions_suspected`, pero no rescata múltiples registros automáticamente.

## Siguiente paso exacto
1. Crear `parser/components/config/src/parser_config/settings.py` con **Pydantic Settings** y migrar la carga de `.env` / `.env.example` a un `ParserSettings` tipado compartido por `llm_normalization` y Azure DI.
2. Añadir el adapter real de proveedor para `llm_normalization` (OpenRouter) detrás del seam existente.
3. Validar estrictamente el JSON devuelto contra el schema `2026-04-24.v1` y persistir artifacts request/response redactados.
4. Ejecutar muestras reales para calibrar mejor el gating (`disabled` vs `pending` vs `needs_review`) antes de habilitar el provider por defecto.

## Addendum de planificación
- Se añadió `docs/OPENROUTER_PROVIDER_PLAN.md` como handoff exacto para el siguiente implementer pass.
- El addendum fija **Pydantic Settings** como requisito explícito, enumera archivos/contratos/config a tocar, define defaults razonables para OpenRouter, especifica validación estricta contra el schema versionado y documenta persistencia redactada de request/response artifacts.

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - `5b84810 feat: add bounded llm normalization seam`
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - rollback recomendado a `a922123` si se quiere volver al estado previo a esta fase
