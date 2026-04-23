# PLAN.md

## 1. Resumen ejecutivo
Construir un MVP local-first para ingerir PDFs de estudio de certificaciones Azure, extraer preguntas a una estructura normalizada, revisarlas manualmente y usarlas en sesiones de práctica por topic.

La recomendación concreta para acelerar el MVP es usar Next.js 15 + React + TypeScript como app única, SQLite con Prisma para persistencia local, y un parser en Python 3.12 organizado con arquitectura Polylith y gestionado con `uv`, porque el ecosistema Python reduce riesgo en extracción de PDF y OCR opcional.

El alcance se divide en fases pequeñas y verificables: bootstrap reproducible, contrato de datos y persistencia, ingestión + parser MVP, revisión manual, práctica por topic y preparación para enriquecimiento posterior con LLM/fuentes oficiales.

Se considera éxito cuando un usuario puede subir un PDF propio, obtener registros estructurados verificables, corregirlos en una UI mínima, lanzar una sesión básica de práctica y ejecutar lint/typecheck/tests/smoke test con comandos reproducibles.

## 2. Supuestos explícitos
- El MVP puede combinar dos runtimes locales, Node para la webapp y Python para el parser, siempre que el arranque quede automatizado y documentado.
- No existe código productivo relevante aún, así que el implementer puede elegir la estructura inicial del repo mientras mantenga commits atómicos y reversibles.
- Los PDFs usados para validación no se versionarán en el repo salvo fixtures propios/controlados sin contenido de terceros.
- El fallback OCR puede quedar preparado detrás de una interfaz y activarse solo si las dependencias locales están presentes; no se exige cobertura universal en el primer corte.
- La primera iteración puede priorizar una revisión manual eficaz sobre precisión perfecta del parser.
- La sesión de práctica del MVP puede ser single-user, local, sin auth ni sincronización.

## 3. Fases numeradas

### Fase 1. Bootstrap reproducible y guardrails del proyecto
- **Objetivo:** dejar una base arrancable, verificable y segura para implementar primero la extracción de texto y el esquema de datos sin improvisación posterior.
- **Tareas:**
  - [ ] Verificar preflight del entorno: `node`, gestor JS elegido, `python3`, `uv`, y utilidades mínimas disponibles.
  - [ ] Elegir y fijar oficialmente el stack del MVP: `pnpm` como gestor JS, Next.js 15 + TypeScript + App Router, Prisma + SQLite, Python 3.12 con `uv` para parser.
  - [ ] Inicializar estructura de app con separación clara entre `web` y workspace Python Polylith (`bases/`, `components/`, `development/`, `projects/`), manteniendo un solo repo y comandos de arranque previsibles.
  - [ ] Crear configuración base de calidad: lint, format, typecheck, test runner JS y `pyproject.toml` + `ruff` + `pre-commit` en la parte Python.
  - [ ] Documentar restricciones legales y de datos en `README.md` o `docs/` antes de añadir ingestión real.
  - [ ] Definir `.env.example` sin secretos y política de logs sin volcado de contenido sensible.
- **Dependencies:** ninguna.
- **Riesgos:**
  - Multiplicar complejidad con dos runtimes.
  - Elegir librerías demasiado pesadas para el MVP.
- **Mitigación:**
  - Mantener la interfaz entre web y parser mínima, por ejemplo comando/worker local o endpoint interno simple.
  - Evitar dependencias de infraestructura externa y Docker en esta fase.
- **Verification/tests:**
  - [ ] `pnpm install`
  - [ ] `pnpm lint`
  - [ ] `pnpm typecheck`
  - [ ] `pnpm test` con al menos un test placeholder útil o contrato básico
  - [ ] `uv sync`
  - [ ] `uv run ruff check`
  - [ ] `uv run ruff format --check`
  - [ ] `uv run pre-commit run --all-files`
- **Done criteria:** repositorio arrancable con stack fijado, comandos base definidos, guardrails de calidad creados y documentación de límites legales presente.
- **Commit when done:** `chore: bootstrap web and parser workspaces with quality gates`

### Fase 2. Contrato de datos y persistencia local
- **Objetivo:** definir la estructura normalizada de preguntas y persistirla de forma local y re-ejecutable.
- **Tareas:**
  - [ ] Diseñar esquema de datos para `documents`, `questions`, `options`, `topics`, `review_status`, `practice_sessions` y metadatos de origen.
  - [ ] Documentar el contrato canónico de una pregunta normalizada: `question_text`, `options`, `correct_answers`, `explanation`, `references`, `source_page`, `parse_confidence`, `needs_review`.
  - [ ] Implementar persistencia local con Prisma + SQLite y migración inicial.
  - [ ] Definir estados explícitos del pipeline: `uploaded`, `parsed`, `needs_review`, `approved`, `practice_ready`, `parse_failed`.
  - [ ] Diseñar estrategia de idempotencia para reingesta del mismo PDF y versionado simple de correcciones manuales.
  - [ ] Añadir fixtures controlados en JSON/texto para tests del parser sin depender de PDFs de terceros.
- **Dependencies:** Fase 1.
- **Riesgos:**
  - Modelo de datos insuficiente para revisión manual o enriquecimiento futuro.
  - Persistencia acoplada al parser de forma difícil de evolucionar.
- **Mitigación:**
  - Separar entidades de origen, datos normalizados y enriquecimiento futuro.
  - Añadir campos extensibles pero no obligatorios para LLM y referencias oficiales.
- **Verification/tests:**
  - [ ] Ejecutar migraciones localmente y recrear DB desde cero.
  - [ ] Test de repositorio/DAO para alta y lectura de preguntas.
  - [ ] Validar que la reingesta no duplica preguntas de un mismo documento sin señalización explícita.
- **Done criteria:** esquema persistente definido, contrato de datos documentado y base lista para conectar parser y UI.
- **Commit when done:** `feat: define normalized schema and local persistence`

### Fase 3. Ingestión de PDF y parser MVP con fallback controlado
- **Objetivo:** permitir subir un PDF y obtener una primera extracción estructurada trazable.
- **Tareas:**
  - [ ] Implementar UI/API de upload con drag and drop y feedback de estado.
  - [ ] Guardar el PDF solo en almacenamiento local temporal o carpeta de trabajo ignorada por git.
  - [ ] Implementar parser primario de texto embebido usando una librería concreta, recomendación: `PyMuPDF` en Python tras una pequeña prueba comparativa acotada a máximo 2 librerías y 90 minutos.
  - [ ] Implementar normalización heurística de bloques a preguntas, opciones, respuestas, explicación y referencias.
  - [ ] Exponer métricas mínimas de parsing por documento: páginas procesadas, preguntas detectadas, preguntas dudosas, errores.
  - [ ] Diseñar interfaz de fallback para OCR/layout, dejando stub o implementación opcional tras feature flag local si la dependencia existe.
  - [ ] Persistir resultado del parseo con trazabilidad a documento y página.
- **Dependencies:** Fase 2.
- **Riesgos:**
  - Formatos de PDF heterogéneos rompen heurísticas iniciales.
  - OCR añade mucha complejidad y dependencias nativas.
- **Mitigación:**
  - Priorizar texto embebido y marcar como `needs_review` toda extracción dudosa.
  - Limitar el alcance del fallback a interfaz preparada y una ruta opcional, sin bloquear el MVP.
- **Verification/tests:**
  - [ ] Test unitario del parser sobre fixture textual controlado.
  - [ ] Test de integración de ingestión que confirme persistencia de registros normalizados.
  - [ ] Smoke test manual con un PDF local permitido y evidencia de estado final.
  - [ ] Verificación de que los logs no imprimen texto completo sensible del PDF.
- **Done criteria:** un PDF puede subirse, procesarse y generar registros persistidos con campos base verificables y estados de revisión.
- **Commit when done:** `feat: add pdf ingestion and structured parser mvp`

### Fase 4. UI de revisión manual y corrección
- **Objetivo:** permitir al usuario inspeccionar y corregir errores de parseo antes de estudiar.
- **Tareas:**
  - [ ] Crear lista de documentos y detalle de resultados parseados.
  - [ ] Implementar editor mínimo por pregunta con campos clave editables y guardado explícito.
  - [ ] Añadir señalización visual de confianza baja, preguntas incompletas y campos faltantes.
  - [ ] Permitir cambio de estado de revisión a `approved` o `needs_review`.
  - [ ] Registrar metadatos básicos de corrección manual, por ejemplo `updated_at` y marca de edición manual.
- **Dependencies:** Fase 3.
- **Riesgos:**
  - La UI se vuelve demasiado ambiciosa para el MVP.
  - Correcciones manuales se pisan con reingestas posteriores.
- **Mitigación:**
  - Mantener edición formulario/tabular simple, sin collaboration ni historial complejo.
  - Definir desde esta fase reglas de reingesta: no sobrescribir cambios aprobados sin confirmación explícita.
- **Verification/tests:**
  - [ ] Test UI básico o integration test de edición y guardado.
  - [ ] Verificación manual de transición de estados de revisión.
  - [ ] Comprobar persistencia correcta tras refrescar la página.
- **Done criteria:** el usuario puede revisar preguntas parseadas, corregir campos y dejar registros listos para práctica.
- **Commit when done:** `feat: add manual review workflow for parsed questions`

### Fase 5. Sesiones de práctica por topic y subconjunto
- **Objetivo:** habilitar el flujo mínimo de estudio usando solo preguntas revisadas.
- **Tareas:**
  - [ ] Implementar selector de práctica por topic, documento o subconjunto filtrable.
  - [ ] Crear sesión local con orden básico de preguntas y almacenamiento de respuestas del usuario.
  - [ ] Mostrar corrección, explicación y referencias disponibles al finalizar cada pregunta o sesión según UX mínima elegida.
  - [ ] Añadir resumen simple de sesión: total, aciertos, topics cubiertos.
  - [ ] Limitar selección del banco a preguntas `approved` o permitir override explícito.
- **Dependencies:** Fase 4.
- **Riesgos:**
  - La UX de práctica distrae del objetivo principal de validación del pipeline.
  - El topic tagging puede ser incompleto al inicio.
- **Mitigación:**
  - Empezar con filtros simples y topic opcional editable.
  - Priorizar sesión funcional sobre analítica avanzada.
- **Verification/tests:**
  - [ ] Test de creación de sesión con subconjunto filtrado.
  - [ ] Smoke test UI de responder una sesión completa.
  - [ ] Verificación de que preguntas no aprobadas no aparecen por defecto.
- **Done criteria:** existe flujo básico de práctica usando preguntas revisadas con filtros mínimos y resultado observable.
- **Commit when done:** `feat: add topic-based practice sessions`

### Fase 6. Preparación de enriquecimiento LLM y hardening MVP
- **Objetivo:** dejar la arquitectura preparada para explicaciones y referencias oficiales sin introducir todavía una dependencia obligatoria de proveedor.
- **Tareas:**
  - [ ] Definir interfaz de enriquecimiento desacoplada, por ejemplo `enrichment provider`, con entradas/salidas y estados (`pending`, `generated`, `failed`, `approved`).
  - [ ] Documentar estrategia de grounding en fuentes oficiales y restricciones legales del enriquecimiento.
  - [ ] Añadir puntos de extensión en modelo de datos para guardar explicación enriquecida, citas y origen de referencia.
  - [ ] Completar README con arquitectura, comandos, límites del MVP y roadmap inmediato.
  - [ ] Ejecutar pase final de calidad y smoke tests end-to-end.
- **Dependencies:** Fases 1 a 5.
- **Riesgos:**
  - Dejar la abstracción demasiado genérica y costosa de implementar.
  - Mezclar contenido original del PDF con output futuro de LLM sin trazabilidad.
- **Mitigación:**
  - Diseñar una interfaz mínima y explícita, sin invocar proveedor real en el MVP.
  - Mantener separación de campos entre parseo fuente, edición humana y enriquecimiento generado.
- **Verification/tests:**
  - [ ] Validar tipos/contratos de la interfaz de enriquecimiento.
  - [ ] Reejecutar suite completa: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `uv run ruff check`, `uv run pre-commit run --all-files`.
  - [ ] Smoke test end-to-end documentado desde upload hasta práctica.
- **Done criteria:** el MVP queda funcional y con puntos de extensión claros para enriquecer preguntas con LLM y documentación oficial.
- **Commit when done:** `docs: finalize mvp architecture and enrichment extension points`

## 4. Riesgos transversales
- **Técnicos:** parsing de PDFs muy variable, OCR dependiente de binarios nativos, coordinación Node/Python.
- **Operativos:** falta de fixtures representativos permitidos, deriva de alcance hacia un producto de estudio completo demasiado pronto.
- **Datos:** duplicación de preguntas, metadatos incompletos, persistencia de contenido sensible en logs o archivos no ignorados.
- **Seguridad/legal:** inclusión accidental de material de terceros en el repo, referencias oficiales mal atribuidas o sin trazabilidad.
- **Mitigaciones globales:**
  - Mantener fixtures propios y carpetas de uploads fuera de git.
  - Marcar incertidumbre del parser con estados de revisión en vez de forzar exactitud falsa.
  - Usar commits atómicos por fase y validaciones reproducibles antes de avanzar.
  - Documentar explícitamente la política de datos y límites legales desde la fase 1.

## 5. Decision log (human gate)
- **Decisión pendiente:** confirmar stack recomendado de dos runtimes.
  - **Recomendación:** Next.js 15 + TypeScript + Prisma/SQLite + parser Python con `uv` y arquitectura Polylith.
  - **Trade-offs:** acelera parsing y modularidad del dominio, pero añade coordinación Node/Python; alternativa full-TS simplifica operaciones pero aumenta riesgo técnico en extracción PDF compleja.
- **Decisión pendiente:** aceptar OCR como capability opcional y no requisito duro del primer MVP.
  - **Recomendación:** sí, dejar interfaz preparada y activar OCR solo con dependencia local explícita.
  - **Trade-offs:** reduce riesgo y tiempo del MVP, pero algunos PDFs escaneados quedarán para una iteración siguiente.
- **Decisión pendiente:** estrategia de reingesta sobre documentos ya corregidos.
  - **Recomendación:** no sobrescribir preguntas aprobadas sin una acción explícita de reparse/versionado.
  - **Trade-offs:** protege edición humana, pero complica ligeramente la lógica de actualización.
- **Decisión pendiente:** UX de práctica inicial.
  - **Recomendación:** flujo secuencial simple por topic/documento, sin temporizador ni analítica avanzada.
  - **Trade-offs:** entrega más rápida y verificable, con menor atractivo visual inicial.

## 6. Execution order summary
1. Ejecutar preflight y fijar stack y herramientas canónicas.
2. Crear base del repo con calidad, README legal y comandos reproducibles.
3. Diseñar contrato de datos y persistencia SQLite/Prisma.
4. Implementar upload + parser MVP + persistencia de resultados.
5. Construir UI de revisión manual y estados de aprobación.
6. Añadir sesiones de práctica con filtros por topic/subconjunto.
7. Cerrar documentación, abstracción de enriquecimiento y smoke tests end-to-end.
