- State: DONE
- Current phase: Implemented real OpenRouter-backed `llm_normalization` via Pydantic Settings
- Last update: 2026-04-24 17:59 UTC

## Progress log
- [x] Added central typed `ParserSettings` with **Pydantic Settings**, repo-root `.env` loading, redacted debug metadata, and shared OpenRouter/Azure DI config
- [x] Migrated extractor selection and CLI boot to consume settings-derived runtime config instead of ad-hoc env reads
- [x] Implemented real OpenRouter provider behind the existing `llm_normalization` seam with bounded retries and strict schema validation against `2026-04-24.v1`
- [x] Kept deterministic fallback intact when provider is disabled or fails validation/transport/runtime checks
- [x] Persisted redacted OpenRouter request/response/failure artifacts under the parse-job directory and indexed them in `ParseJob`
- [x] Added/updated tests for settings, fail-fast config validation, provider success/retry/failure paths, redacted artifact persistence, and settings-backed Azure extractor config
- [x] Updated `.env.example`, data-contract docs, TypeScript contract mirrors, and parser workspace dependency config

## Blockers
- No code blocker remains for this slice
- True end-to-end live OpenRouter/Azure DI validation still requires the user’s real `.env` credentials and sample documents outside git

## Pending approvals
- Ninguna para este pass; quedó listo para probarse con credenciales reales del usuario

## Next steps
- Probar un parse job real con `.env` poblado (`OPENROUTER_API_KEY` + Azure DI creds) y revisar artifacts/resultados sobre PDFs reales
- Ajustar gating/conservative review flags con muestras reales si el provider rescata demasiado poco o demasiado
- Si la calibración sale bien, decidir si conviene habilitar `PARSER_LLM_NORMALIZATION_ENABLED=true` por entorno de staging/demo
