from __future__ import annotations

import json
import sys

import pymupdf

from bootstrap import bootstrap_parser_pythonpath


def preview(path: str, number: int) -> bytes:
    with pymupdf.open(path) as document:
        if not document.is_pdf or document.needs_pass or not 1 <= number <= len(document):
            raise ValueError("Invalid source page")
        page = document[number - 1]
        scale = min(2.2, 1650 / max(page.rect.width, page.rect.height))
        pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        return pixmap.tobytes("jpg", jpg_quality=87)


def parse(path: str):
    """Use only the local adapter and never create CLI debug artifacts for browser uploads."""
    bootstrap_parser_pythonpath()
    from parser_cli.parse_job import build_study_payload
    from parser_extractor.local_layout import LocalLayoutAdapter
    from parser_normalizer import LlmNormalizationRuntimeConfig, normalize_canonical_document

    extracted = LocalLayoutAdapter().extract(path)
    parsed = normalize_canonical_document(
        extracted.canonical_document,
        llm_runtime_config=LlmNormalizationRuntimeConfig(enabled=False),
    )
    return build_study_payload(parsed)


def main():
    pymupdf.TOOLS.mupdf_display_errors(False)
    pymupdf.TOOLS.mupdf_display_warnings(False)
    if len(sys.argv) == 3:
        sys.stdout.buffer.write(preview(sys.argv[1], int(sys.argv[2])))
    elif len(sys.argv) == 2:
        print(json.dumps(parse(sys.argv[1]), ensure_ascii=False))
    else:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
