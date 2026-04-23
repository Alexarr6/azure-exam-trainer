# TASK_CONTRACT.md

## Objective
Construir el MVP inicial de una web app de ingestión de PDFs para estudio de certificaciones Azure. El MVP debe aceptar PDFs subidos por el usuario, extraer preguntas/opciones/respuestas/explicaciones/referencias a una estructura persistente, permitir revisión manual y dejar preparado el camino para sesiones de práctica y enriquecimiento con LLM apoyado en documentación oficial.

## Technical Context
- Repo/path: `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer`
- Stack/runtime: webapp local con React/Next.js para UI y parser Python con arquitectura Polylith para extracción/normalización ejecutable en local
- Dependencias críticas:
  - librería de parsing de PDF con soporte de texto embebido
  - estrategia de fallback para layout/OCR si el PDF no es parseable directamente
  - almacenamiento local simple para MVP

## Scope
- [x] Inicializar base del proyecto y arquitectura clara
- [x] Implementar upload de PDF con feedback de procesamiento
- [x] Diseñar contrato de datos de pregunta normalizada
- [x] Implementar primero el pipeline de extracción estructurada de texto, opciones, respuesta final y referencias
- [x] Persistir resultados y mostrarlos en una UI de revisión
- [x] Preparar navegación por topic y sesiones de práctica
- [x] Dejar interfaz/abstracción lista para enriquecimiento posterior con LLM y fuentes oficiales

## Non-goals
- [x] No publicar datasets ni contenido de terceros en el repo
- [x] No añadir scraper específico para sitios externos
- [x] No resolver auth, billing, multiusuario o despliegue empresarial en esta iteración
- [x] No perseguir OCR perfecto universal en el primer corte; primero texto embebido y parsing estructural

## Acceptance Criteria (checklist)
- [x] Existe una página funcional para arrastrar y subir un PDF
- [x] El sistema genera registros estructurados con `question_text`, `options`, `correct_answers` o estado equivalente, `explanation`, `references` y metadatos de origen cuando sea posible
- [x] Hay una pantalla o flujo para revisar el parseo antes de usarlo para estudio
- [x] Hay una base de sesión de práctica por topic o conjunto de preguntas
- [x] El repo deja por escrito las restricciones legales/operativas del producto
- [x] Hay comandos verificables para lint, test y arranque local

## Verification
Comandos o checks verificables:
```bash
# por concretar por el planner/implementer según stack final
# npm install / pnpm install
# npm run dev
# npm run lint
# npm run test
# parser fixture test
```

## Delivery Expectations
- Artefactos esperados:
  - app base arrancable
  - parser MVP
  - modelo de datos documentado
  - flujo de revisión inicial
  - documentación de arquitectura y roadmap
- Formato de reporte:
  - resumen de fases completadas
  - riesgos abiertos
  - comandos ejecutados y evidencia mínima

## Safety Constraints
- No secretos en repo/logs.
- No acciones destructivas sin aprobación.
- No cambios fuera del workspace salvo autorización explícita.
- No incluir contenido de terceros ni material de examen en el repositorio.
- Si se usan PDFs de ejemplo, deben ser fixtures propios/controlados o aportados por el usuario fuera del repo.
