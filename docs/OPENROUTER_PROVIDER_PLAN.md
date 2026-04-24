# OpenRouter provider integration plan for `llm_normalization`

## Goal
Connect a real OpenRouter-backed provider behind the existing `llm_normalization` seam without changing the already-approved stage boundary, schema version, prompt version, gating rules, or deterministic fallback path.

This pass must also move runtime configuration to **Pydantic Settings** loaded from `.env`, with the same approach used for both OpenRouter and Azure Document Intelligence credentials.

## Scope of the next implementer pass
1. Add a typed settings layer with **Pydantic Settings**.
2. Wire OpenRouter as the first real `llm_normalization` provider.
3. Validate provider JSON strictly against the existing versioned schema (`2026-04-24.v1`).
4. Persist redacted request/response artifacts for audit.
5. Keep deterministic normalization as the fallback on disabled/skipped/failed provider paths.

## Explicit non-goals
- Do not change the prompt/schema contract version in this pass.
- Do not widen v1 to multi-question output.
- Do not move `llm_normalization` earlier in the pipeline.
- Do not commit real secrets or a real `.env` file.

## Planned defaults
- Provider id: `openrouter`
- OpenRouter base URL: `https://openrouter.ai/api/v1`
- Default timeout: `30` seconds
- Default retries: `1` retry after the initial attempt (max 2 total attempts)
- Retryable failures: network timeout, transport 429, transport 5xx, invalid non-JSON response only when no successful parse was produced
- Non-retryable failures: schema mismatch after valid JSON parse, explicit 4xx auth/config errors, empty candidate input
- Default model env example: `openai/gpt-4.1-mini` (cheap/reasonable default; configurable)
- Stage remains disabled unless explicitly enabled by env/settings

## Files/contracts the implementer should touch

### New Python settings/config layer
- `parser/components/config/src/parser_config/__init__.py` or equivalent new config component
- `parser/components/config/src/parser_config/settings.py`
- `parser/pyproject.toml`

### Existing Python runtime files likely to change
- `parser/components/normalizer/src/parser_normalizer/llm_normalization.py`
- `parser/components/normalizer/src/parser_normalizer/canonical_pipeline.py`
- `parser/components/contracts/src/parser_contracts/models.py`
- `parser/components/contracts/src/parser_contracts/reboot.py`
- `parser/bases/cli/src/parser_cli/main.py`
- `parser/bases/cli/src/parser_cli/parse_job.py`
- `parser/components/extractor/src/parser_extractor/azure_document_intelligence.py`
- `parser/components/extractor/src/parser_extractor/selector.py` if extractor/config selection is env-driven there

### Repo/root config/docs expected to change
- `.env.example`
- `docs/DATA_CONTRACT.md`
- `docs/LLM_NORMALIZATION_PLAN.md`
- `STATUS.md`
- `RESULTS.md`

### Tests/fixtures expected to change
- `parser/tests/test_llm_normalization.py`
- `parser/tests/test_parse_job_persistence.py`
- `parser/tests/test_cli_pipeline.py`
- `parser/tests/test_azure_document_intelligence_adapter.py`
- new fixtures under `parser/tests/fixtures/llm_normalization/`

## Required settings model
Use **Pydantic Settings** as the single typed entrypoint for runtime config.

Recommended shape:
- `ParserSettings`
  - `parser_output_root: str = "var/parser"`
  - `parser_active_extractor: str = "legacy_pymupdf_text"`
  - `llm_normalization_enabled: bool = False`
  - `llm_normalization_provider: str | None = None`
  - `openrouter_api_key: SecretStr | None = None`
  - `openrouter_model: str = "openai/gpt-4.1-mini"`
  - `openrouter_base_url: str = "https://openrouter.ai/api/v1"`
  - `openrouter_timeout_seconds: int = 30`
  - `openrouter_max_retries: int = 1`
  - `azure_document_intelligence_endpoint: str | None = None`
  - `azure_document_intelligence_api_key: SecretStr | None = None`
  - `azure_document_intelligence_api_version: str = "2024-11-30"`
  - `azure_document_intelligence_model_id: str = "prebuilt-layout"`

Recommended settings behavior:
- load from repo-root `.env`
- `extra="ignore"`
- validate positive timeout/retry bounds
- expose helper methods for redacted dumps/log-safe metadata
- never serialize `SecretStr` raw values into artifacts or exceptions

## `.env.example` changes required
Keep existing Azure DI values but align naming and style with the new typed settings layer. Add:

- `PARSER_LLM_NORMALIZATION_ENABLED="false"`
- `PARSER_LLM_NORMALIZATION_PROVIDER="openrouter"`
- `OPENROUTER_API_KEY="replace-me"`
- `OPENROUTER_MODEL="openai/gpt-4.1-mini"`
- `OPENROUTER_BASE_URL="https://openrouter.ai/api/v1"`
- `OPENROUTER_TIMEOUT_SECONDS="30"`
- `OPENROUTER_MAX_RETRIES="1"`

Keep Azure DI entries and load them through the same `ParserSettings` object rather than ad-hoc `os.getenv` calls.

## Provider design behind the seam
Add a small provider client/adapter behind `llm_normalization`, for example:
- `LlmNormalizationProvider` protocol with `normalize_candidate(...) -> LlmNormalizedQuestion`
- `OpenRouterLlmNormalizationProvider`

Responsibilities:
- receive bounded candidate input plus prompt/schema metadata
- call OpenRouter chat/completions or responses endpoint in JSON-only mode
- return a parsed/validated `LlmNormalizedQuestion`
- surface typed failures for auth, transport, timeout, invalid JSON, and schema violations

Keep provider-specific HTTP logic out of the canonical pipeline; the pipeline should only know:
- whether provider is configured/enabled
- whether the candidate was skipped/pending/failed/completed
- validated output or failure reason

## Strict validation contract
The output is accepted only if all of the following pass:
1. HTTP call succeeds.
2. Response body yields a single candidate JSON object.
3. JSON parses successfully.
4. `LlmNormalizedQuestion.model_validate(...)` passes with `extra="forbid"`.
5. `review_flags` values remain inside the approved closed set.
6. Option labels / correct answers are normalized but not invented.

Recommended failure mapping:
- parse/schema failure => candidate stage `failed`, deterministic result kept, review reason added
- provider transport failure => candidate stage `failed`, deterministic result kept, review reason added
- disabled => `skipped`
- missing provider/api key while enabled => `pending` only if that remains the current product choice; otherwise prefer immediate startup/config validation failure in CLI entrypoints

Recommendation: once Pydantic Settings is added, fail fast in CLI/runtime boot if:
- `PARSER_LLM_NORMALIZATION_ENABLED=true`
- and provider is `openrouter`
- but `OPENROUTER_API_KEY` is missing

## Artifact persistence and redaction
Persist request/response artifacts under the existing parse-job artifact directory, e.g.:
- `llm_normalization.request.redacted.json`
- `llm_normalization.response.redacted.json`
- optional `llm_normalization.failure.json`

Request artifact should contain:
- job id / candidate ordinal / page
- provider name
- model
- prompt version
- schema version
- redacted settings metadata (`timeout_seconds`, `max_retries`, no secrets)
- bounded candidate input text
- never raw Authorization header or API key

Response artifact should contain:
- provider name
- model if returned
- status code
- provider request id if available
- raw text/body only after header/token redaction
- parsed JSON if present
- validation result / failure reason

Artifact redaction rules:
- never persist `Authorization`, `api_key`, bearer tokens, or full signed URLs
- if request/response bodies can echo secrets, redact known secret values before write
- store user-content artifacts with `redaction="user_content"`
- store debug metadata with descriptions that make review easy without opening sensitive files first

## Implementation sequence for the next implementer
1. Add `pydantic-settings` dependency and create `ParserSettings`.
2. Refactor Azure DI env loading to use `ParserSettings` too.
3. Replace `LlmNormalizationRuntimeConfig.from_env()` with config derived from `ParserSettings`.
4. Add provider protocol + OpenRouter implementation.
5. Wire provider selection in `llm_normalization` without changing stage placement.
6. Persist redacted request/response artifacts into the parse-job directory.
7. Tighten parse-job/contracts if needed to reference new artifact kinds or candidate results.
8. Run targeted tests + lint/type checks.

## Minimum tests/checks for the implementer
### Python
- `uv --directory parser run pytest tests/test_llm_normalization.py tests/test_parse_job_persistence.py tests/test_cli_pipeline.py tests/test_azure_document_intelligence_adapter.py`
- `uv --directory parser run ruff check .`
- `uv --directory parser run ruff format --check .`

### TypeScript compatibility
- `./node_modules/.bin/vitest run tests/contracts.test.ts tests/parser-backbone.test.ts`
- `./node_modules/.bin/tsc --noEmit`

### Required new/updated test coverage
- settings load defaults from `.env.example`-compatible env names
- settings reject invalid timeout/retry values
- enabled OpenRouter path fails fast when API key missing
- provider success path returns validated `LlmNormalizedQuestion`
- provider invalid JSON path marks candidate `failed`
- provider schema violation path marks candidate `failed`
- provider transport/429 path honors bounded retry policy
- parse job persistence writes redacted request/response artifacts and does not leak secrets
- Azure DI adapter still works through `ParserSettings`

## Risks to watch
- accidentally mixing provider HTTP concerns into canonical pipeline logic
- leaking secrets in persisted artifacts or exceptions
- silently accepting JSON that passes parsing but fails schema intent
- creating config drift by leaving Azure DI on raw env access while OpenRouter uses Settings
- changing downstream app contracts when this pass only needs seam integration

## Recommended atomic commit
Use a single logical commit once docs/status/results/tests are in sync, e.g.:
- `feat: wire openrouter llm normalization via pydantic settings`

## Exact first step for the implementer
Create `parser/components/config/src/parser_config/settings.py` with a **Pydantic Settings** `ParserSettings` model and switch the existing `LlmNormalizationRuntimeConfig.from_env()` call sites to consume that typed settings object instead of reading environment variables directly.
