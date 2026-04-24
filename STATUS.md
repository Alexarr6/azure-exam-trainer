- State: DONE
- Current phase: Planner handoff for next implementation pass — real OpenRouter provider behind `llm_normalization` via Pydantic Settings
- Last update: 2026-04-24 17:50 UTC

## Progress log
- [x] Materializado `llm_normalization` como stage opcional y gated en el pipeline canónico, sin invocar aún proveedor real
- [x] Versionados schema estricto `2026-04-24.v1` y prompt template `2026-04-24.v1` con reglas anti-invención, JSON-only y ejemplos representativos
- [x] Añadido registro runtime en `ParseJob`/payloads para `skipped | pending | failed | completed` por candidato elegible
- [x] Añadido handling para no romper el pipeline cuando no hay proveedor activo: se conserva la salida determinista y se deja el stage en `skipped` o `pending`
- [x] Añadidos fixtures/tests para noisy single-question, answer contamination y mixed-question candidate con `multiple_questions_suspected`
- [x] Verificados contratos Python/TS, persistence del `ParseJob`, prompt artifact y gating/failure handling localmente
- [x] Planificado el siguiente pass de implementación real con OpenRouter detrás del seam existente y configuración obligatoria mediante **Pydantic Settings**
- [x] Documentados archivos a tocar, defaults razonables, estrategia de validación estricta y persistencia redactada de artifacts en `docs/OPENROUTER_PROVIDER_PLAN.md`

## Blockers
- No hay bloqueo de diseño para esta pasada
- La llamada real a proveedor LLM/OpenRouter sigue fuera de alcance hasta que el implementer ejecute el pass ya planificado

## Pending approvals
- Ninguna imprescindible para arrancar el siguiente pass; se asumen defaults razonables para OpenRouter, timeout/retries y layout de settings salvo instrucción contraria

## Next steps
- Implementar `ParserSettings` con **Pydantic Settings** y migrar a ese entrypoint tanto `llm_normalization` como Azure Document Intelligence
- Implementar el adapter/proveedor real de OpenRouter detrás de `llm_normalization` respetando el schema/prompt/gating ya fijados
- Añadir validación estricta del JSON devuelto por proveedor y persistencia del artifact de request/response redactado
- Ejecutar los tests/checks mínimos documentados y luego medir con muestras reales si el gating actual necesita endurecerse
