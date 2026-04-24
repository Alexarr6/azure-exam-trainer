# RESULTS.md

## Resumen de entrega
Se corrigió el bug de segmentación canónica que impedía detectar preguntas reales del `canonical_document.json` generado por `azure_document_intelligence`. El problema venía de dos sitios: la regex de inicio de pregunta era demasiado estrecha y el filtro de chrome descartaba labels válidos cuando llegaban con role `header`.

## Cambios realizados
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
  - amplié `QUESTION_START_RE` para soportar estos formatos reales:
    - `Question #1`
    - `Question #1 Topic 1`
    - `Question 1`
    - `Q1`
    - `Topic 1 Question #7`
  - ajusté `_is_page_chrome()` para no eliminar bloques `header`/`footer` si en realidad son un marcador válido de pregunta
  - con eso, el bloque válido pasa a abrir candidate y el contenido siguiente deja de caer en `ignored block before first question marker`
- `parser/tests/test_canonical_pipeline.py`
  - añadí cobertura para los formatos reales anteriores en un test único con fixture representativo
  - añadí un test específico para asegurar que el contenido inmediatamente posterior a un label válido en `header` queda dentro de la pregunta y no como bloque ignorado
- `STATUS.md`, `RESULTS.md`
  - actualizados para este pass

## Verificación ejecutada
### Verificación positiva
- Inspección del artifact real problemático en `parser/var/parser/.../canonical_document.json` para confirmar formatos observados como `Question #1 Topic 1`, `Question #3`, `Question #8`, `Question #10 Topic 1`
- Revisión de diff para comprobar que el cambio queda acotado al pipeline canónico y sus tests

### Verificación bloqueada en entorno
Intenté correr la batería mínima pedida, pero este shell no tiene el runtime utilizable del proyecto:
- `uv --directory parser run pytest tests/test_canonical_pipeline.py` → bloqueado porque `uv` no está en `PATH`
- `python3 -m pytest ...` con site-packages del `.venv` → bloqueado porque el entorno del parser fue construido para Python 3.12 y aquí solo hay Python 3.11, por lo que falla `pydantic_core`
- los entrypoints en `parser/.venv/bin/*` apuntan además a `/home/pi/...`, así que no son ejecutables directamente en esta sesión

## Riesgos / limitaciones abiertas
- Falta verificación runtime final en un entorno con Python 3.12 funcional
- La regex nueva está intencionalmente acotada a los formatos pedidos; si aparecen variantes todavía más ruidosas (`Question-7`, `Que 7`, OCR muy roto), podría hacer falta otra pasada
- No hice smoke end-to-end del parse real aquí por la limitación de runtime anterior, así que todavía conviene confirmar que el candidate detector ya alimenta correctamente el gating LLM

## Siguiente paso exacto
1. Entrar en un entorno del repo con Python 3.12 y `uv` operativos
2. Ejecutar:
   - `uv --directory parser run pytest tests/test_canonical_pipeline.py`
   - `uv --directory parser run pytest`
   - `uv --directory parser run ruff check .`
3. Repetir el parse real del PDF/artifact que fallaba para validar que ya no aparece `No question candidates detected from canonical document`
4. Si el smoke sale bien, seguir con el siguiente pass sobre gating/normalización solo si aparece un nuevo cuello de botella

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - pendiente de crear al cierre de este pass
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - rollback recomendado al commit inmediatamente anterior a los commits de este pass
