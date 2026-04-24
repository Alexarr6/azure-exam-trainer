# PROJECT_BRIEF.md

## 1) Nombre del proyecto
azure-exam-pdf-trainer

## 2) Objetivo (1-2 frases)
Evolucionar la base actual de la web app para convertir el parser textual MVP en un pipeline modular de extracción y ensamblado de preguntas, con Azure Document Intelligence como primer extractor serio pero intercambiable. El sistema debe mantener una representación canónica interna estable para que en el futuro podamos sustituir Azure por OCR local, PyMuPDF, Docling u otros adapters sin reescribir el resto del flujo.

## 3) Contexto técnico
- Repo/path: `/home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer`
- Base existente: Next.js + React + TypeScript + Prisma/SQLite + parser Python local ya funcional en modo MVP textual
- Nueva dirección: pipeline por contratos con adapters de extracción desacoplados, modelo intermedio canónico, segmentación/assembly, normalización, scoring y revisión
- Runtime/entorno: desarrollo local en OpenClaw workspace, con uso permitido de Azure mientras haya crédito disponible, sin acoplar la arquitectura a un único proveedor

## 4) Inputs / Outputs
- Inputs:
  - PDFs subidos manualmente por el usuario
  - Metadatos opcionales del examen (ej. AZ-104, AZ-900)
  - Respuestas crudas de extractores (`azure_document_intelligence` primero; futuros `pymupdf`, `ocr_local`, `docling`, etc.)
  - Fuentes oficiales para enriquecimiento posterior
- Outputs:
  - Artefactos crudos por extractor para debug/auditoría
  - Modelo canónico intermedio de documento y layout
  - Preguntas normalizadas persistidas en JSON/DB
  - Flags de confianza y cola de revisión
  - UI de revisión/navegación/práctica sobre resultados ya ensamblados

## 5) In scope
- [x] Reencuadrar la arquitectura del parser actual a un pipeline modular por interfaces estables
- [x] Definir un canonical intermediate model independiente del extractor
- [x] Implementar Azure Document Intelligence como adapter inicial de extracción
- [x] Diseñar y construir módulos separados de segmentación, ensamblado, normalización y scoring
- [x] Mantener persistencia local de artefactos y resultados parseados
- [x] Exponer resultados y estados de revisión en la UI existente
- [x] Dejar preparada la arquitectura para extractores futuros y fallback LLM acotado

## 6) Out of scope (do-not)
- [x] Rehacer el producto desde cero o crear un repo nuevo sin necesidad
- [x] Acoplar la lógica del dominio directamente al JSON específico de Azure
- [x] Usar el LLM como parser ciego de documentos completos
- [x] Incluir contenido, dumps o datasets de terceros en el repo
- [x] Multiusuario, auth compleja o sync cloud en esta iteración
- [x] Producción pública con distribución de material de estudio de terceros

## 7) Criterios de aceptación
- [x] Existe un contrato explícito para cambiar de extractor sin romper segmentación/normalización
- [x] Azure DI puede procesar al menos un PDF y aterrizar su salida en el modelo canónico
- [x] El sistema genera preguntas estructuradas a partir del pipeline modular, no del parser textual monolítico actual
- [x] Los resultados incluyen confianza, trazabilidad y artefactos suficientes para revisar errores
- [x] La base del proyecto sigue dejando claro el límite legal: código sí, contenido de terceros no

## 8) Tests / verificaciones requeridas
- [x] Comandos reproducibles de arranque local del frontend y backend/pipeline
- [x] Tests o fixtures para el adapter Azure y para la conversión al modelo canónico
- [x] Verificación automatizada de segmentación/normalización sobre fixtures controlados
- [x] Lint/typecheck/test del código principal
- [x] Smoke test de ingestión end-to-end con muestra local permitida y extractor configurable

## 9) Entrega esperada
- Formato (branch/commits/PR/artefacto): trabajo en branch de iteración con commits atómicos por módulo o fase
- Evidencias mínimas: plan aprobado, arquitectura modular documentada, adapter Azure funcional, pipeline demostrable, documentación de contratos y límites del MVP

## 10) Riesgos / restricciones
- Seguridad: no guardar secretos ni exponer contenido sensible en logs o artefactos crudos
- Datos: solo manejar PDFs aportados por el usuario, sin redistribución de contenido de terceros
- Operación: Azure acelera el extractor inicial pero no debe convertirse en dependencia arquitectónica rígida
- Calidad: el mayor riesgo es acoplar segmentación/normalización al formato actual del proveedor en vez de al modelo canónico
