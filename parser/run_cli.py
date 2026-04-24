from __future__ import annotations

from bootstrap import bootstrap_parser_pythonpath

bootstrap_parser_pythonpath()

from parser_cli.main import main  # noqa: E402


if __name__ == "__main__":
    raise SystemExit(main())
