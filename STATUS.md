- State: DONE
- Current phase: Fix canonical question-marker detection for real Azure DI output
- Last update: 2026-04-24 18:56 UTC

## Progress log
- [x] Located the regression in `parser_normalizer/canonical_pipeline.py`: valid question labels like `Question #3` and `Question #1 Topic 1` were rejected by `QUESTION_START_RE`
- [x] Confirmed a second contributing bug: `_is_page_chrome()` dropped all `header`/`footer` blocks, including real question labels emitted as `header` by `azure_document_intelligence`
- [x] Expanded question-start detection to support real-world formats required in this pass: `Question #1`, `Question #1 Topic 1`, `Question 1`, `Q1`, `Topic 1 Question #7`
- [x] Preserved valid header/footer question labels during segmentation so following stem/option blocks are attached to the candidate instead of warned as ignored
- [x] Added targeted canonical pipeline tests covering these marker shapes and the “content immediately after valid label” regression

## Blockers
- Runtime verification is partially blocked in this session environment:
  - `uv` is not available on `PATH`
  - system Python is 3.11, while the parser env/site-packages were built for Python 3.12
  - the checked-in `.venv` entrypoints point to `/home/pi/...` and are not directly runnable here
- Because of that, I could not complete repo-native `pytest` / `ruff` execution from this session despite preparing the focused test coverage

## Pending approvals
- Ninguna para este pass

## Next steps
- Ejecutar en un entorno con Python 3.12 + `uv` funcional:
  - `uv --directory parser run pytest tests/test_canonical_pipeline.py`
  - `uv --directory parser run pytest`
  - `uv --directory parser run ruff check .`
- Hacer smoke del parse real que fallaba para confirmar que ya aparecen candidates y que el LLM deja de quedar en `skipped`
