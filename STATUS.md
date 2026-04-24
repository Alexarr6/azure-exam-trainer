- State: DONE
- Current phase: Planning addendum for Fase 6 — bounded `llm_normalization` inserted after candidate assembly and before final normalization/persistence
- Last update: 2026-04-24 17:25 UTC

## Progress log
- [x] Revisado el reboot plan vigente y la documentación de contratos antes de proponer la integración LLM
- [x] Definido el punto exacto de integración: `candidate assembly -> deterministic pre-clean -> llm_normalization (gated) -> validation -> confidence/review`
- [x] Documentado un schema JSON estricto y contenido para la fase: `question_text`, `options`, `correct_answers`, `explanation`, `references`, `review_flags`
- [x] Redactado prompt en inglés con reglas anti-invención, JSON-only y ejemplos representativos de ruido, answer contamination y bloques mezclados
- [x] Registrada la recomendación de **no** soportar `multiple_questions` como output principal en v1; tratarlo como `review_flag` para no complicar persistencia/scoring/provenance
- [x] Actualizados `PLAN.md` y `docs/LLM_NORMALIZATION_PLAN.md` con gating, riesgos, mitigaciones y primer paso exacto para implementer

## Blockers
- No hay bloqueo de planning
- Sigue pendiente validación posterior con muestras reales para comprobar si el schema mínimo aguanta casos frecuentes de mezcla severa

## Pending approvals
- Decidir si el implementer debe limitar el primer paso a contratos/fixtures/prompt versionado o si también puede dejar preparado el seam runtime sin proveedor activo

## Next steps
- Implementer: añadir el stage contractual `llm_normalization` sin llamadas reales al modelo, versionar schema/prompt y fijar reglas de gating/failure en el `ParseJob`
- Preparar fixtures de bloques ensamblados con ruido realista: single question noisy, answer contamination y mixed-question candidate
- Después de eso, evaluar con muestras reales si hace falta una v2 con rescue multi-question separado del contrato principal
