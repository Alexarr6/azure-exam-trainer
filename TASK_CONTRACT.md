# TASK_CONTRACT.md

## Objective
Evolucionar el proyecto existente hacia un pipeline modular de extracción de preguntas para PDFs de estudio, usando Azure Document Intelligence como primer adapter de extracción pero manteniendo contratos internos estables para poder sustituir el extractor en el futuro. La iteración debe transformar el parser textual MVP en una arquitectura por módulos: extractor adapter -> canonical intermediate model -> segmentation/assembly -> normalization -> confidence/review -> export/UI.

## Technical Context
- Repo/path: `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer`
- Stack/runtime actual: webapp local con React/Next.js para UI, Prisma/SQLite para persistencia y parser Python local con arquitectura Polylith
- Restricción arquitectónica central: el dominio no debe acoplarse al formato de Azure ni al parser textual actual
- Dependencias críticas:
  - Azure Document Intelligence como extractor inicial utilizable con crédito disponible
  - contrato canónico de documento/layout independiente del proveedor
  - estrategia de segmentación y ensamblado desacoplada del extractor
  - persistencia local de artefactos, resultados y flags de revisión

## Scope
- [x] Auditar y reaprovechar la base existente del repo sin reiniciar el proyecto desde cero
- [x] Redefinir el contrato técnico hacia arquitectura modular por interfaces estables
- [x] Diseñar el canonical intermediate model del documento extraído
- [x] Implementar o planificar el adapter inicial `azure_document_intelligence`
- [x] Separar claramente módulos de segmentación, ensamblado, normalización y scoring
- [x] Mantener o adaptar la UI/persistencia para revisión sobre los nuevos resultados del pipeline
- [x] Preparar puntos de extensión para extractores futuros y fallback LLM acotado

## Non-goals
- [x] No crear un proyecto nuevo ni duplicar el repo actual sin motivo
- [x] No seguir invirtiendo en el parser textual plano como arquitectura principal
- [x] No usar el LLM para parsear documentos completos a ciegas
- [x] No publicar datasets ni contenido de terceros en el repo
- [x] No resolver auth, billing, multiusuario o despliegue empresarial en esta iteración

## Acceptance Criteria (checklist)
- [x] Existe una interfaz clara de extractor intercambiable
- [x] Existe un modelo canónico intermedio explícito y documentado
- [x] Azure DI puede integrarse como adapter inicial y producir artefactos compatibles con el modelo canónico
- [x] Segmentación/normalización funcionan sobre el modelo canónico, no sobre el formato crudo del proveedor
- [x] El sistema produce preguntas estructuradas con trazabilidad, confianza y revisión posible
- [x] Hay comandos verificables para lint, test y arranque local

## Verification
Comandos o checks verificables:
```bash
pnpm lint
pnpm typecheck
pnpm test
uv --directory parser run pytest
uv --directory parser run ruff check .
uv --directory parser run ruff format --check .
uv --directory parser run pre-commit run --all-files
# smoke test de ingestión con extractor configurable
```

## Delivery Expectations
- Artefactos esperados:
  - arquitectura modular documentada
  - contratos de extractor + canonical model + normalized question model
  - adapter Azure DI inicial
  - pipeline base demostrable con scoring/review
  - roadmap claro para extractores alternativos y fallback LLM
- Formato de reporte:
  - resumen de fases completadas
  - riesgos abiertos
  - comandos ejecutados y evidencia mínima

## Safety Constraints
- No secretos en repo/logs/fixtures.
- No acciones destructivas sin aprobación.
- No cambios fuera del workspace salvo autorización explícita.
- No incluir contenido de terceros ni material de examen en el repositorio.
- Si se usan PDFs o respuestas de proveedor para tests, deben ser fixtures propios/controlados o artefactos locales ignorados por git.
