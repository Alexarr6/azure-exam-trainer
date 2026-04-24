- State: DONE
- Current phase: Fase 1 completada — freeze del baseline legacy + contratos/backbone inicial del reboot modular
- Last update: 2026-04-24 12:18 UTC

## Progress log
- [x] Releído el contexto aprobado (`AGENTS.md`, `PLAN.md`, `docs/PARSER_REBOOT_PROPOSAL.md`) antes de tocar código
- [x] Congelado el parser textual actual como `legacy baseline` en contrato/documentación, sin borrarlo
- [x] Definidos los contratos base del nuevo pipeline: `ExtractorAdapter`, canonical intermediate model, parse job y artifact metadata
- [x] Confirmado que el normalized question model existente sigue siendo el contrato downstream reutilizable
- [x] Añadida estructura mínima verificable para el backbone modular en TypeScript y Python
- [x] Añadido `LegacyPyMuPDFTextAdapter` como wrapper explícito del baseline legacy para comparación/diagnóstico
- [x] Ejecutadas verificaciones relevantes en TS y Python
- [x] Commit(s) atómicos creados para docs y backbone

## Blockers
- Ningún bloqueo crítico para Fase 1

## Pending approvals
- Ninguna adicional para cerrar Fase 1 ya aprobada

## Next steps
- Implementar Fase 2/Fase 3 conectando un primer adapter real (`azure_document_intelligence`) a los contratos ya fijados
- Mapear raw artifact -> canonical document -> payload normalizado sin acoplar el dominio al JSON del proveedor
- Añadir smoke test/fixture controlado del adapter una vez entre Azure DI
