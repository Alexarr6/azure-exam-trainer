from __future__ import annotations

import sys
from pathlib import Path


def parser_workspace_root() -> Path:
    return Path(__file__).resolve().parent


def parser_source_paths(root: Path | None = None) -> list[Path]:
    workspace_root = root or parser_workspace_root()
    patterns = (
        "bases/*/src",
        "components/*/src",
        "development/*/src",
        "projects/*/src",
    )
    paths: list[Path] = []
    for pattern in patterns:
        paths.extend(sorted(path for path in workspace_root.glob(pattern) if path.is_dir()))
    return paths


def bootstrap_parser_pythonpath(root: Path | None = None) -> list[str]:
    added: list[str] = []
    for path in parser_source_paths(root):
        resolved = str(path.resolve())
        if resolved not in sys.path:
            sys.path.insert(0, resolved)
            added.append(resolved)
    return added
