from pathlib import Path

from bootstrap import bootstrap_parser_pythonpath, parser_source_paths, parser_workspace_root


def test_parser_source_paths_discovers_workspace_src_directories() -> None:
    root = parser_workspace_root()

    source_paths = parser_source_paths(root)

    assert root / "bases" / "cli" / "src" in source_paths
    assert root / "components" / "config" / "src" in source_paths
    assert root / "components" / "contracts" / "src" in source_paths
    assert root / "components" / "extractor" / "src" in source_paths
    assert root / "components" / "normalizer" / "src" in source_paths


def test_bootstrap_parser_pythonpath_adds_src_directories_once(monkeypatch) -> None:
    monkeypatch.setattr("sys.path", [])

    added_once = bootstrap_parser_pythonpath(Path(__file__).resolve().parents[1])
    added_twice = bootstrap_parser_pythonpath(Path(__file__).resolve().parents[1])

    assert added_once
    assert added_twice == []
