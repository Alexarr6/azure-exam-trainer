# PROJECT_BRIEF.md

## 1) Nombre del proyecto
azure-exam-pdf-trainer

## 2) Objetivo (1-2 frases)
Construir una web app que permita arrastrar un PDF de estudio de certificaciones Azure, extraer preguntas y respuestas de forma estructurada, revisarlas y practicar por topic o sesión. El sistema debe poder enriquecer cada pregunta con explicaciones y referencias basadas en fuentes oficiales, sin incluir datasets de terceros en el repositorio.

## 3) Contexto técnico
- Repo/path: `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer`
- Stack principal: webapp con frontend React/Next.js y backend/pipeline de extracción local
- Runtime/entorno: desarrollo local en OpenClaw workspace, sin depender de Docker para el MVP

## 4) Inputs / Outputs
- Inputs:
  - PDFs subidos manualmente por el usuario
  - Metadatos opcionales del examen (ej. AZ-104, AZ-900)
  - Fuentes oficiales para enriquecimiento posterior
- Outputs:
  - Preguntas estructuradas en formato persistente (JSON/DB)
  - UI para revisión, navegación y práctica por topic/sesión
  - Explicaciones y referencias enriquecidas por pregunta

## 5) In scope
- [x] Página de ingestión con drag and drop de PDF
- [x] Pipeline de extracción estructurada de pregunta, opciones, respuesta, explicación y referencias
- [x] Almacenamiento local de resultados parseados
- [x] UI mínima para revisar y corregir resultados del parseo
- [x] Sesiones de práctica por topic o conjunto de preguntas
- [x] Arquitectura preparada para enriquecimiento con LLM + fuentes oficiales

## 6) Out of scope (do-not)
- [x] Incluir contenido, dumps o datasets de terceros en el repo
- [x] Scraping o importadores dedicados a sitios externos tipo ExamTopics
- [x] Multiusuario, auth compleja o sync cloud en el MVP
- [x] App móvil nativa
- [x] Producción pública con distribución de material de estudio de terceros

## 7) Criterios de aceptación
- [x] La app permite subir al menos un PDF local y lanzar el proceso de ingestión
- [x] El sistema extrae una estructura base por pregunta con campos verificables
- [x] El usuario puede revisar visualmente el resultado y detectar/corregir errores de parseo
- [x] El usuario puede iniciar una sesión de práctica filtrando por topic o subconjunto
- [x] La base del proyecto deja claro el límite legal: repositorio con código, sin contenido de terceros

## 8) Tests / verificaciones requeridas
- [x] Comando de arranque local del frontend y backend
- [x] Verificación automatizada del parser con al menos un fixture controlado
- [x] Lint/typecheck/test del código principal
- [x] Smoke test de ingestión end-to-end con muestra local permitida

## 9) Entrega esperada
- Formato (branch/commits/PR/artefacto): trabajo en branch de iteración con commits atómicos por fase
- Evidencias mínimas: plan aprobado, app arrancable, parser demostrable, documentación de arquitectura y límites del MVP

## 10) Riesgos / restricciones
- Seguridad: no guardar secretos ni exponer contenido sensible en logs
- Datos: solo manejar PDFs aportados por el usuario, sin redistribución de contenido de terceros
- Operación: el parseo de PDF puede requerir fallback entre texto embebido, layout parsing y OCR
