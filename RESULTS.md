# RESULTS.md

## Resumen de entrega
Se completó la Fase 1 del reboot modular del parser con cambios mínimos y seguros: el parser textual actual quedó congelado explícitamente como baseline legacy, se fijaron los contratos base del nuevo pipeline y se dejó una estructura inicial verificable para enchufar en la siguiente pasada un extractor serio como Azure Document Intelligence.

## Cambios realizados
- `docs/DATA_CONTRACT.md`
  - se documentó el freeze del baseline legacy
  - se definieron límites de `ExtractorAdapter`
  - se cerró el canonical intermediate model
  - se definieron estados de parse job, metadata de artefactos y política para `var/parser/...`
  - se dejó explícito que la UI de review/practice queda downstream
- `lib/parser-backbone.ts`
  - nuevo backbone TS con schemas/contracts para extractor descriptor, canonical document, parse job y artifact metadata
  - constante `LEGACY_PARSER_BASELINE` para dejar trazabilidad explícita del parser congelado
- `lib/contracts.ts`
  - reexporta el backbone nuevo sin romper el payload actual consumido por la app
- `tests/parser-backbone.test.ts`
  - tests del backbone nuevo y de la metadata de job/artefactos
- `parser/components/contracts/src/parser_contracts/reboot.py`
  - contratos Python equivalentes para extractor descriptor, canonical document, parse job, warnings y artefactos
- `parser/components/contracts/src/parser_contracts/__init__.py`
  - exporta los contratos nuevos sin eliminar los legacy vigentes
- `parser/components/extractor/src/parser_extractor/legacy_adapter.py`
  - nuevo wrapper `LegacyPyMuPDFTextAdapter` que encapsula el extractor actual como baseline explícito
- `parser/components/extractor/src/parser_extractor/__init__.py`
  - exporta el adapter legacy junto al extractor previo
- `parser/tests/test_reboot_contracts.py`
  - tests del descriptor legacy y del parse job envelope en Python

## Verificación ejecutada
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts` → OK
- `./node_modules/.bin/tsc --noEmit` → OK
- `/home/node/.local/bin/uv --directory parser run pytest tests/test_normalizer.py tests/test_reboot_contracts.py` → OK

## Riesgos / limitaciones abiertas
- El pipeline modular todavía no está conectado al flujo real de upload; en esta pasada se fijó el backbone, no la sustitución funcional del parser.
- Azure Document Intelligence aún no está implementado; solo quedó preparado el seam para enchufarlo sin contaminar el dominio.
- El parser legacy sigue teniendo las limitaciones documentadas; se mantiene solo como baseline de comparación/diagnóstico.
- No se ejecutó lint en esta pasada porque el gate mínimo útil ya quedó cubierto por tests + typecheck y el repo arrastra ruido de entorno fuera del alcance de Fase 1.

## Siguiente paso exacto
Implementar un adapter `azure_document_intelligence` que:
1. reciba el PDF,
2. persista artefacto raw local,
3. mapee la respuesta al `CanonicalDocument`,
4. emita `ParseJob`/warnings/artifacts,
5. deje intacto el contrato downstream de preguntas normalizadas.

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - `docs: freeze legacy parser baseline and define reboot contracts`
  - `feat: add modular parser backbone contracts`
- Rollback/review hint:
  - `git log --oneline -n 5`
  - revisar o revertir desde `feat: add modular parser backbone contracts` si se quiere deshacer solo la columna vertebral nueva
