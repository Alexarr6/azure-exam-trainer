- State: DONE
- Current phase: Fase 4 inicial completada — selector configurable de extractor, conexión del extractor activo al flujo CLI real y primera segmentación/assembly sobre `CanonicalDocument`
- Last update: 2026-04-24 13:00 UTC

## Progress log
- [x] Releído el contexto aprobado (`AGENTS.md`, `PLAN.md`, `docs/PARSER_REBOOT_PROPOSAL.md`) antes de tocar código
- [x] Añadido selector configurable del extractor activo con whitelist explícita (`legacy_pymupdf_text`, `azure_document_intelligence`)
- [x] Conectado el extractor configurado al entrypoint CLI real sin romper el schema downstream del payload JSON actual
- [x] Mantenida separación por capas entre selector/extractor, modelo canónico y normalización downstream
- [x] Implementada primera capa de segmentación/assembly sobre `CanonicalDocument` con detección inicial de preguntas, agrupación mínima de opciones, supresión básica de chrome y warnings de compatibilidad
- [x] Añadidos tests del selector, flujo CLI conectado y segmentación/assembly canónicos
- [x] Actualizada configuración segura en `.env.example` para seleccionar extractor y root de artifacts
- [x] Ejecutadas verificaciones relevantes en TS y Python

## Blockers
- No hay bloqueo de implementación para esta fase inicial del pipeline conectado
- La llamada real a Azure DI sigue sin verificarse extremo a extremo por falta de credenciales/recurso en este entorno; la conexión quedó cubierta con fixtures/tests y seam de configuración

## Pending approvals
- Ninguna adicional para cerrar esta pasada

## Next steps
- Enriquecer la segmentación/assembly con continuidad multi-page, supresión más robusta de page chrome y mejor detección de stems/opciones fragmentadas
- Añadir `ParseJob`/artifacts de normalized output al flujo ejecutable para completar la trazabilidad end-to-end
- Empezar la fase de confidence/review más explícita sobre señales del candidate assembly
