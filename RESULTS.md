# RESULTS.md

## Resumen de entrega
Se completó el pass de ergonomía operativa del parser: ahora puede ejecutarse limpiamente desde la raíz del repo sin exportar `PYTHONPATH` a mano ni usar rutas frágiles tipo `parser/parser/...`. Quedó además un `Makefile` corto y usable para sync, run, lint, test y app dev.

## Cambios realizados
- `parser/bootstrap.py`
  - nuevo bootstrap que descubre automáticamente los `*/src` del workspace Polylith
  - inyecta esos paths en `sys.path` una sola vez para evitar imports rotos
- `parser/run_cli.py`
  - nuevo entrypoint estable para lanzar el parser desde repo root con `uv --directory parser run python run_cli.py ...`
- `Makefile`
  - nuevos targets: `help`, `parser-preflight`, `parser-sync`, `parser-run`, `parser-run-azure`, `parser-run-legacy`, `parser-test`, `parser-lint`, `app-dev`
  - `UV` ahora se resuelve por `PATH` (`UV ?= uv`) y sigue siendo overrideable si alguien quiere fijar una ruta explícita
  - `parser-preflight` / `parser-sync` / `parser-run*` / `parser-test` / `parser-lint` ya no dependen de `pnpm`
  - `pnpm` queda reservado para targets del frontend (`app-dev`)
  - `parser-run` acepta `PDF=...` y `EXTRACTOR=...`
- `parser/tests/test_bootstrap.py`
  - cobertura mínima del bootstrap de paths
- `README.md`
  - quickstart actualizado para usar `make parser-sync` y `make app-dev` sin asumir un home concreto para `uv`
  - documentación corta del flujo real de parser desde repo root y nota del override `UV=/ruta/a/uv`
- `STATUS.md`, `RESULTS.md`
  - trazabilidad actualizada para este pass

## Verificación ejecutada
- `make parser-preflight` → OK
- `make parser-sync` → OK
- `make parser-run-legacy PDF=var/uploads/sample-azure.pdf` → OK; el runner ya encuentra `parser_cli` sin `PYTHONPATH` manual y produce JSON compatible
- `make parser-test` → OK
- `make parser-lint` → OK

## Riesgos / limitaciones abiertas
- El smoke real con PDF dentro de `var/test-pdfs/` sigue condicionado por permisos del archivo existente (`var/test-pdfs/az_104.pdf` no es legible desde esta sesión).
- `parser-run` valida existencia/lectura del PDF, pero los extractores cloud siguen dependiendo de `.env` real del usuario para Azure/OpenRouter.
- La UX quedó limpia desde la raíz del repo; no intenté hacer “magia” para ejecutar fuera del repo porque sería más frágil y menos segura.

## Siguiente paso exacto
1. `cd /home/node/.openclaw/workspace/repos/azure-exam-pdf-trainer`
2. `make parser-sync`
3. `make parser-run PDF=/ruta/legible/al/pdf.pdf EXTRACTOR=azure_document_intelligence`
4. Si quieres usar el extractor legacy: `make parser-run-legacy PDF=/ruta/legible/al/pdf.pdf`

## Resumen git
- Branch: `iter/003`
- Commits de esta pasada:
  - pendiente de crear al cierre de este pass
- Para revisar/rollback tras esta pasada:
  - `git log --oneline -n 8`
  - rollback recomendado al commit inmediatamente anterior a los commits de este pass
