- State: DONE
- Current phase: Fase 5 iniciada y cerrada en esta pasada — scoring explícito de confidence, reasons trazables en normalized output y decisión formal de estado final en `ParseJob`
- Last update: 2026-04-24 16:10 UTC

## Progress log
- [x] Releído el contexto aprobado (`AGENTS.md`, `PLAN.md`, `docs/PARSER_REBOOT_PROPOSAL.md`) antes de tocar código
- [x] Añadida una capa separada de scoring (`parser_normalizer.scoring`) para evaluar stems, opciones, final answer, referencias y evidencia multi-block sin acoplarla al extractor
- [x] Extendidos los contratos Python/TS con `confidence_reasons`, `decision` y `ParseJob.confidence` manteniendo compatibilidad con el payload downstream actual
- [x] Formalizada la decisión final `completed|needs_review|failed` a partir de señales explícitas del documento normalizado
- [x] Persistidas razones/señales tanto en `parse_job.json` como en `normalized_questions.json`, y expuestas además en el payload CLI bajo campos adicionales no disruptivos
- [x] Añadidos tests razonables para scoring/reasons/estado final en pipeline canónico, persistencia de `ParseJob`, CLI y contratos TS
- [x] Ejecutadas verificaciones relevantes en TS y Python

## Blockers
- No hay bloqueo funcional para cerrar esta pasada
- La llamada real a Azure DI sigue sin verificarse extremo a extremo por falta de credenciales/recurso en este entorno; la integración quedó validada por fixtures/tests y seam de configuración
- Existe un directorio `var/test-pdfs` con ownership `root` ya presente en el repo de trabajo; no afectó a la implementación, pero impide limpiarlo localmente sin permisos elevados

## Pending approvals
- Ninguna adicional para cerrar esta pasada

## Next steps
- Enriquecer las señales de scoring con heurísticas más finas de consistencia de opciones/explanations y continuidad multi-page compleja
- Hacer smoke e2e real con Azure DI cuando haya credenciales/recurso disponibles para contrastar scoring/warnings contra payloads remotos reales
- Preparar la siguiente fase lógica: endurecer segmentación/assembly para fragmentación severa y chrome menos repetitivo
