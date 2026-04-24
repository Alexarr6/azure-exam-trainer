# RESULTS.md

## Resumen de entrega
Se corrigió el bug del adapter real de Azure Document Intelligence: ahora el cliente HTTP espera correctamente a que la operación asíncrona termine en `succeeded` antes de devolver/persistir el payload. Con eso, `azure_document_intelligence.raw.json` deja de guardar solo el estado inicial `running` y el mapper recibe el `analyzeResult` final útil.

## Cambios realizados
- `parser/components/extractor/src/parser_extractor/azure_document_intelligence.py`
  - amplié `HttpAzureDocumentIntelligenceClient` con polling real de operaciones async de Azure DI
  - el flujo ahora hace:
    - `POST` de inicio
    - lectura de `operation-location` (aceptando header en minúscula o mayúscula)
    - lectura del body inicial si existe
    - polling `GET` repetido hasta `status = succeeded`
  - añadí manejo explícito de:
    - `status = failed` con mensaje que incluye `error.code` / `error.message` cuando existen
    - timeout por agotamiento de `max_poll_attempts`
    - estados inesperados tanto en la respuesta inicial como durante polling
  - añadí knobs razonables y trazables en el cliente:
    - `poll_interval_seconds`
    - `max_poll_attempts`
  - mantuve intacto el resto del pipeline; la persistencia del raw artifact no cambió de sitio, pero ahora recibe el payload final correcto
- `parser/tests/test_azure_document_intelligence_adapter.py`
  - mantuve el test del adapter que valida persistencia de raw + canonical + parse job
  - añadí tests específicos del cliente HTTP para cubrir:
    - respuesta inicial `running` + transición a `succeeded`
    - operación `failed`
    - timeout razonable tras agotar polls
- `STATUS.md`, `RESULTS.md`
  - actualizados para este pass

## Verificación ejecutada
### Verificación positiva
- `parser/.venv/bin/ruff check parser/components/extractor/src/parser_extractor/azure_document_intelligence.py parser/tests/test_azure_document_intelligence_adapter.py` ✅
- revisión del diff para confirmar que el cambio queda acotado al adapter HTTP y sus tests, sin tocar frontend ni payload downstream
- verificación lógica del flujo: `adapter.extract()` ya persistía exactamente lo que devuelve `client.analyze_document()`, así que al devolver el payload final `succeeded` el artifact raw queda corregido sin cambiar el contrato del pipeline

### Verificación bloqueada en entorno
No pude correr `pytest` en este shell por limitaciones del runtime:
- `uv` no está disponible en `PATH`
- el proyecto requiere Python 3.12, pero el sistema aquí expone Python 3.11
- los symlinks de `parser/.venv/bin/python*` apuntan a `/home/pi/...` y no son utilizables directamente en esta sesión

## Riesgos / limitaciones abiertas
- Falta validación E2E real contra Azure DI con credenciales/recurso reales
- El timeout usa `max_poll_attempts` + `poll_interval_seconds`; es razonable y trazable, pero quizá convenga ajustarlo tras observar documentos más pesados en entorno real
- Si Azure devuelve variantes no contempladas del header o un payload no-JSON, hoy se falla de forma explícita; eso es preferible a persistir basura, pero conviene observar si hace falta compat extra

## Siguiente paso exacto
1. En un entorno con Python 3.12 y `uv` funcionales, ejecutar:
   - `uv --directory parser run pytest tests/test_azure_document_intelligence_adapter.py`
   - `uv --directory parser run pytest`
2. Repetir el parse real del PDF que fallaba
3. Confirmar en artifacts que:
   - `azure_document_intelligence.raw.json` contiene `status: succeeded` y `analyzeResult`
   - `canonical_document.json` ya no sale con `pages: []`
4. Si ese smoke pasa, cerrar este bug y solo abrir otra pasada si aparece un problema nuevo aguas abajo

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - pendiente de crear al cierre de este pass
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - rollback recomendado al commit inmediatamente anterior a los commits de este pass
