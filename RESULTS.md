# RESULTS.md

## Resumen de entrega
Se completó la siguiente fase planificada del reboot modular: ya existe un adapter inicial `azure_document_intelligence` que persiste el raw artifact local, mapea Azure DI al `CanonicalDocument`, y compone `ParseJob`/warnings/artifacts sin acoplar el dominio al JSON crudo del proveedor.

## Cambios realizados
- `parser/components/extractor/src/parser_extractor/azure_document_intelligence.py`
  - nuevo cliente HTTP de Azure DI con long-running operation poll básico
  - nuevo mapper `AzureDocumentIntelligenceMapper` para convertir `paragraphs/pages` del provider al backbone canónico
  - nuevo adapter `AzureDocumentIntelligenceAdapter` que persiste raw + canonical artifacts y expone helper para `ParseJob`
  - helper `build_parse_job(...)` para separar metadata de job del cliente/provider
- `parser/components/extractor/src/parser_extractor/__init__.py`
  - exporta el adapter, mapper, cliente HTTP y helper nuevos sin romper exports existentes
- `parser/tests/fixtures/azure_document_intelligence/layout_response.json`
  - fixture controlado de respuesta Azure DI para tests reproducibles
- `parser/tests/test_azure_document_intelligence_adapter.py`
  - tests del mapping `raw -> CanonicalDocument`
  - tests de persistencia de artifacts locales y composición de `ParseJob`
- `parser/tests/test_reboot_contracts.py`
  - añade cobertura del descriptor/capabilities del adapter Azure
- `.env.example`
  - placeholders seguros para endpoint, api key, api version y model id de Azure DI
- `.gitignore`
  - ignora `var/parser/*` dejando `var/parser/.gitkeep` como raíz persistible versionada
- `var/parser/.gitkeep`
  - deja preparada la ubicación de artifacts locales documentada por contrato
- `STATUS.md`
  - actualizado con el avance y límites reales de esta pasada

## Verificación ejecutada
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `/home/node/.local/bin/uv --directory parser run pytest tests/test_normalizer.py tests/test_reboot_contracts.py tests/test_azure_document_intelligence_adapter.py` → OK
- `/home/node/.local/bin/uv --directory parser run ruff check .` → OK
- `/home/node/.local/bin/uv --directory parser run ruff format --check components/extractor/src/parser_extractor/azure_document_intelligence.py tests/test_azure_document_intelligence_adapter.py tests/test_reboot_contracts.py` → OK

## Riesgos / limitaciones abiertas
- No se validó una llamada real end-to-end contra Azure DI porque este entorno no tiene credenciales ni recurso activo; la verificación quedó cubierta con fixtures y tests del seam.
- El adapter todavía no está conectado al entrypoint CLI ni al flujo real de upload; el contrato downstream permanece intacto, pero aún no se usa en producción local.
- El mapper actual aterriza `pages + paragraphs` y warnings básicos; la detección semántica de bloques de pregunta/opciones sigue siendo trabajo de la fase de segmentación/assembly.
- `supports_ocr` sigue en `False` a propósito; no se introdujo OCR ni fallback LLM en esta pasada.

## Siguiente paso exacto
1. Hacer configurable el extractor activo en el parser CLI/app.
2. Conectar `azure_document_intelligence` al pipeline ejecutable preservando el payload downstream existente.
3. Implementar segmentación y assembly exclusivamente sobre `CanonicalDocument`.

## Resumen git
- Branch: `iter/003`
- Commits previos en la rama:
  - `docs: freeze legacy parser baseline and define reboot contracts`
  - `feat: add modular parser backbone contracts`
- Rollback/review hint:
  - `git log --oneline -n 6`
  - revisar o revertir desde el commit `feat: add azure document intelligence extractor adapter` para deshacer solo esta fase
