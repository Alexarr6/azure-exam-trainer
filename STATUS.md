- State: DONE
- Current phase: Fase 6 implementation pass — bounded `llm_normalization` seam/runtime stage added between candidate assembly and final normalization
- Last update: 2026-04-24 17:35 UTC

## Progress log
- [x] Materializado `llm_normalization` como stage opcional y gated en el pipeline canónico, sin invocar aún proveedor real
- [x] Versionados schema estricto `2026-04-24.v1` y prompt template `2026-04-24.v1` con reglas anti-invención, JSON-only y ejemplos representativos
- [x] Añadido registro runtime en `ParseJob`/payloads para `skipped | pending | failed | completed` por candidato elegible
- [x] Añadido handling para no romper el pipeline cuando no hay proveedor activo: se conserva la salida determinista y se deja el stage en `skipped` o `pending`
- [x] Añadidos fixtures/tests para noisy single-question, answer contamination y mixed-question candidate con `multiple_questions_suspected`
- [x] Verificados contratos Python/TS, persistence del `ParseJob`, prompt artifact y gating/failure handling localmente

## Blockers
- No hay bloqueo para esta pasada
- La llamada real a proveedor LLM/OpenRouter sigue intencionadamente fuera de alcance

## Pending approvals
- Ninguna para cerrar esta fase; el siguiente gate humano es decidir cuándo conectar el provider real detrás del seam ya versionado

## Next steps
- Implementar el adapter/proveedor real detrás de `llm_normalization` (probablemente OpenRouter) respetando el schema/prompt/gating ya fijados
- Añadir validación estricta del JSON devuelto por proveedor y persistencia del artifact de request/response redactado
- Medir con muestras reales si el gating actual necesita endurecerse o si hace falta una ruta v2 separada para rescates multi-question
