import importlib
import json
import sys

from parser_contracts import CanonicalBlock, CanonicalDocument, CanonicalPage
from parser_extractor import LegacyPyMuPDFTextAdapter

cli_main = importlib.import_module("parser_cli.main")


class StubExtractor:
    descriptor = LegacyPyMuPDFTextAdapter.descriptor

    def extract(self, file_path: str):
        return type(
            "StubExtractResult",
            (),
            {
                "canonical_document": CanonicalDocument(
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
                                    text="Answer: A",
                                    source_extractor_name=self.descriptor.name,
                                    source_extractor_version=self.descriptor.version,
                                ),
                            ],
                        )
                    ],
                )
            },
        )()


def test_cli_pipeline_uses_configured_extractor_and_emits_compatible_payload(
    monkeypatch, capsys
) -> None:
    monkeypatch.setattr(cli_main, "build_extractor", lambda requested_name=None: StubExtractor())
    monkeypatch.setattr(
        sys, "argv", ["parser_cli.main", "sample.pdf", "--extractor=legacy_pymupdf_text"]
    )

    exit_code = cli_main.main()
    output = json.loads(capsys.readouterr().out)

    assert exit_code == 0
    assert output["metrics"]["questionCount"] == 1
    assert output["questions"][0]["questionText"] == "Which service stores blobs?"
    assert output["questions"][0]["options"][0]["isCorrect"] is True
