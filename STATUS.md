- State: DONE
- Current phase: Fix Azure Document Intelligence async polling so raw artifacts persist final succeeded payload
- Last update: 2026-04-24 19:15 UTC

## Progress log
- [x] Confirmed the Azure DI adapter bug is in the real HTTP client path: it only performed a single poll after `operation-location`, so real runs could persist a `status: running` payload as `azure_document_intelligence.raw.json`
- [x] Updated `HttpAzureDocumentIntelligenceClient` to read the initial response body, follow `operation-location`, and continue polling until `status = succeeded`
- [x] Added explicit handling for `failed`, timeout exhaustion, and unexpected statuses with traceable error messages
- [x] Kept the downstream pipeline intact: adapter persistence still writes whatever `analyze_document()` returns, which is now the final useful payload for mapping
- [x] Added focused adapter/client tests covering running→succeeded, failed operation, and poll timeout
- [x] Ran `parser/.venv/bin/ruff check` successfully on the changed extractor and test files

## Blockers
- Full pytest execution is still blocked in this session environment:
  - `uv` is not available on `PATH`
  - system Python is 3.11, while the parser env/site-packages were built for Python 3.12
  - the checked-in `.venv` Python entrypoints point to `/home/pi/...` and are not directly runnable here
- Because of that, I could not run repo-native `pytest` end to end from this shell

## Pending approvals
- Ninguna para este pass

## Next steps
- En un entorno con Python 3.12 + `uv` funcional, ejecutar:
  - `uv --directory parser run pytest tests/test_azure_document_intelligence_adapter.py`
  - `uv --directory parser run pytest`
  - `uv --directory parser run ruff check .`
- Repetir el parse real que fallaba y validar que:
  - `azure_document_intelligence.raw.json` ya contiene `status: succeeded` + `analyzeResult`
  - `canonical_document.json` deja de salir con `pages: []`
