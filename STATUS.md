- State: DONE
- Current phase: Fase 3 inicial completada — adapter `azure_document_intelligence` con mapping canónico, artifacts persistibles y parse job metadata
- Last update: 2026-04-24 12:22 UTC

## Progress log
- [x] Releído el contexto aprobado (`AGENTS.md`, `PLAN.md`, `docs/PARSER_REBOOT_PROPOSAL.md`) antes de tocar código
- [x] Mantenidos los contratos del reboot ya fijados en Fase 1 como frontera estable
- [x] Implementado `AzureDocumentIntelligenceAdapter` sin acoplar el dominio al JSON crudo del proveedor
- [x] Separados cliente/provider HTTP, mapper `Azure -> CanonicalDocument` y composición de `ParseJob`/artifacts
- [x] Persistidos artifacts locales `extractor_raw` y `canonical_document` bajo `var/parser/<job-id>/...`
- [x] Añadidos fixture y tests del mapping, artifacts y metadata del parse job
- [x] Documentada configuración placeholder en `.env.example` sin secretos reales
- [x] Ejecutadas verificaciones relevantes en TS y Python

## Blockers
- No hay bloqueo de implementación para el seam del adapter
- La llamada real a Azure DI no se validó extremo a extremo por falta de credenciales/recurso en este entorno

## Pending approvals
- Ninguna adicional para cerrar esta pasada

## Next steps
- Conectar este adapter al flujo ejecutable del parser sin romper el payload downstream actual
- Añadir selección configurable de extractor (`legacy_pymupdf_text` vs `azure_document_intelligence`)
- Empezar la siguiente fase: segmentación y assembly sobre `CanonicalDocument`
