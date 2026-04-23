# STACK_CONTEXT.md — Web App

## Objetivo funcional
Permitir ingestión de PDFs de estudio, extracción estructurada de preguntas y experiencia de revisión/práctica por topics en una web app local-first.

## Frontend
- Framework: recomendado Next.js + React
- Estado: por decidir entre estado local + server actions/API routes o equivalente simple
- Routing/UI kit: App Router y UI mínima productiva, sin dependencia pesada salvo que acelere el MVP

## Backend
- Framework/API style: app web en Next.js y parser Python organizado con arquitectura Polylith
- Auth: ninguna en MVP
- Integraciones: abstracción para proveedor LLM y fetch de fuentes oficiales en fase posterior

## Datos
- DB: SQLite o almacenamiento local simple para MVP
- Migraciones: ligeras, solo si la elección de DB lo requiere
- Seeds: no incluir datasets de terceros; usar fixtures controlados y/o PDFs aportados manualmente

## Calidad
- Tests unitarios/integración/e2e: unitarios para parser + smoke test de ingestión + test básico UI si entra en alcance
- Lint/format/typecheck: obligatorio según stack elegido

## Baseline Python (si aplica)
- Arquitectura: Polylith para separar bricks de parsing, normalización y enriquecimiento futuro
- Gestor de entorno/dependencias: `uv`
- Configuración canónica: `pyproject.toml` + `workspace.toml` si aplica a la estructura Polylith elegida
- Lint/format: `ruff`
- Hooks de higiene: `pre-commit` con `ruff-check` y `ruff-format`
- Ejecución/verificación: preferir `uv run ...` y evitar depender de paquetes globales del host

## Deploy
- Entornos: local/dev primero
- Build/release: no prioritaria en MVP, pero la app debe poder arrancar de forma reproducible
- Observabilidad: logs básicos de ingestión y errores de parsing, sin volcar contenido sensible innecesario
