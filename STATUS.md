- State: DONE
- Current phase: Fase 4 reforzada + persistencia end-to-end del `ParseJob` completadas — artifacts coherentes del flujo real, `normalized_questions` persistido y segmentación inicial mejorada para continuidad multi-page/chrome recurrente
- Last update: 2026-04-24 13:12 UTC

## Progress log
- [x] Releído el contexto aprobado (`AGENTS.md`, `PLAN.md`, `docs/PARSER_REBOOT_PROPOSAL.md`) antes de tocar código
- [x] Mantenido el selector configurable del extractor activo sin romper legacy baseline ni el contrato downstream actual
- [x] Persistido end-to-end el cierre del flujo CLI con `ParseJob` final, `parse_job.json`, artifact `normalized_questions` y escritura garantizada de `canonical_document` cuando el extractor no lo deja ya persistido
- [x] Añadida trazabilidad coherente del flujo real con `job_id`, `document_sha256`, warnings normalizados y status final `completed|needs_review`
- [x] Reforzada la segmentación/assembly canónica con supresión de chrome recurrente entre páginas, filtrado de ruido fino frecuente y join más razonable de continuaciones wrap/multi-page
- [x] Mantenida separación por capas entre extractor, canonical model, segmentación/assembly y normalized output
- [x] Añadidos tests de persistencia del parse job/artifacts, flujo CLI conectado y segmentación reforzada multi-page/chrome
- [x] Ejecutadas verificaciones relevantes en TS y Python

## Blockers
- No hay bloqueo funcional para cerrar esta pasada
- La llamada real a Azure DI sigue sin verificarse extremo a extremo por falta de credenciales/recurso en este entorno; la integración quedó validada por fixtures/tests y seam de configuración
- Existe un directorio `var/test-pdfs` con ownership `root` ya presente en el repo de trabajo; no afectó a la implementación, pero impide limpiarlo localmente sin permisos elevados

## Pending approvals
- Ninguna adicional para cerrar esta pasada

## Next steps
- Empezar scoring más explícito de confidence/review usando señales del candidate assembly y del parse job final
- Seguir endureciendo segmentación para stems/opciones muy fragmentados y chrome menos repetitivo/obvio
- Hacer smoke e2e real con Azure DI cuando haya credenciales/recurso disponibles para validar artifacts remotos reales
