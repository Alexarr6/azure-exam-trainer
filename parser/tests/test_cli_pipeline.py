import importlib
import json
import sys
from pathlib import Path

import pytest

from parser_config import ParserSettings
from parser_contracts import CanonicalBlock, CanonicalDocument, CanonicalPage, ExtractResult
from parser_extractor import LegacyPyMuPDFTextAdapter

cli_main = importlib.import_module("parser_cli.main")


class StubExtractor:
    descriptor = LegacyPyMuPDFTextAdapter.descriptor

    def extract(self, file_path: str, *, job_id: str | None = None):
        return ExtractResult(
            canonical_document=CanonicalDocument(
                source_name=file_path,
                extractor=self.descriptor,
                pages=[
                    CanonicalPage(
                        page_number=1,
                        blocks=[
                            CanonicalBlock(
                                block_id="p1-b0",
                                page_number=1,
                                reading_order=0,
                                text="1. Which service stores blobs?",
                                source_extractor_name=self.descriptor.name,
                                source_extractor_version=self.descriptor.version,
                            ),
                            CanonicalBlock(
                                block_id="p1-b1",
                                page_number=1,
                                reading_order=1,
                                text="A. Azure Blob Storage",
                                source_extractor_name=self.descriptor.name,
                                source_extractor_version=self.descriptor.version,
                            ),
                            CanonicalBlock(
                                block_id="p1-b2",
                                page_number=1,
                                reading_order=2,
                                text="B. Azure Files",
                                source_extractor_name=self.descriptor.name,
                                source_extractor_version=self.descriptor.version,
                            ),
                            CanonicalBlock(
                                block_id="p1-b3",
                                page_number=1,
                                reading_order=3,
                                text="Answer: A",
                                source_extractor_name=self.descriptor.name,
                                source_extractor_version=self.descriptor.version,
                            ),
                        ],
                    )
                ],
            )
        )


def test_cli_pipeline_uses_configured_extractor_emits_compatible_payload_and_persists_parse_job(
    monkeypatch, capsys, tmp_path
) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")
    output_root = tmp_path / "parser-output"

    monkeypatch.setenv("PARSER_OUTPUT_ROOT", str(output_root))
    monkeypatch.setattr(
        cli_main, "build_extractor", lambda config=None, requested_name=None: StubExtractor()
    )
    monkeypatch.setattr(
        sys,
        "argv",
        ["parser_cli.main", str(input_pdf), "--extractor=legacy_pymupdf_text"],
    )

    exit_code = cli_main.main()
    output = json.loads(capsys.readouterr().out)

    assert exit_code == 0
    assert output["metrics"]["questionCount"] == 1
    assert output["questions"][0]["questionText"] == "Which service stores blobs?"
    assert output["questions"][0]["options"][0]["isCorrect"] is True
    assert output["questions"][0]["confidenceReasons"][0]["code"] == "stem-present"
    assert output["parseJob"]["status"] == "completed"
    assert output["parseJob"]["confidence"]["overallConfidence"] >= 0.85
    assert output["parseJob"]["decision"]["status"] == "completed"

    artifact_paths = {
        artifact["kind"]: artifact["path"] for artifact in output["parseJob"]["artifacts"]
    }
    assert "normalized_questions" in artifact_paths
    assert "canonical_document" in artifact_paths
    assert (
        json.loads(Path(artifact_paths["normalized_questions"]).read_text(encoding="utf-8"))[
            "questions"
        ][0]["question_text"]
        == "Which service stores blobs?"
    )
    parse_job_path = output_root / output["parseJob"]["jobId"] / "parse_job.json"
    assert parse_job_path.exists()


def test_cli_pipeline_fails_fast_when_openrouter_enabled_without_api_key(
    monkeypatch, tmp_path
) -> None:
    input_pdf = tmp_path / "sample.pdf"
    input_pdf.write_bytes(b"%PDF-1.4\n%stub\n")

    monkeypatch.setattr(
        cli_main,
        "get_parser_settings",
        lambda: ParserSettings(
            PARSER_LLM_NORMALIZATION_ENABLED=True,
            PARSER_LLM_NORMALIZATION_PROVIDER="openrouter",
            OPENROUTER_API_KEY=None,
        ),
    )
    monkeypatch.setattr(sys, "argv", ["parser_cli.main", str(input_pdf)])

    with pytest.raises(ValueError):
        cli_main.main()
