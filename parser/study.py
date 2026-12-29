from __future__ import annotations

import json
import math
import sys

import pymupdf

from bootstrap import bootstrap_parser_pythonpath


def _page_edge(value, bound):
    """Snap a page limit that drifted by a few floating-point units in JSON storage."""
    if value is None or math.isclose(value, bound, rel_tol=0, abs_tol=1e-9):
        return bound
    return value


def preview(
    path: str,
    number: int,
    top: float = 0,
    bottom: float | None = None,
    left: float = 0,
    right: float | None = None,
) -> bytes:
    with pymupdf.open(path) as document:
        if not document.is_pdf or document.needs_pass or not 1 <= number <= len(document):
            raise ValueError("Invalid source page")
        page = document[number - 1]
        bottom = _page_edge(bottom, page.rect.height)
        right = _page_edge(right, page.rect.width)
        if not (
            math.isfinite(left)
            and math.isfinite(right)
            and 0 <= left < right <= page.rect.width
            and math.isfinite(top)
            and math.isfinite(bottom)
            and 0 <= top < bottom <= page.rect.height
        ):
            raise ValueError("Invalid source window")
        rect = pymupdf.Rect(left, top, right, bottom)
        scale = min(2.5, 1650 / max(rect.width, rect.height))
        pixmap = page.get_pixmap(
            matrix=pymupdf.Matrix(scale, scale), alpha=False, clip=rect, annots=False
        )
        return pixmap.tobytes("jpg", jpg_quality=87)


def parse(path: str):
    """Use only the local adapter and never create CLI debug artifacts for browser uploads."""
    bootstrap_parser_pythonpath()
    from parser_cli.parse_job import build_study_payload
    from parser_extractor.local_layout import LocalLayoutAdapter
    from parser_normalizer import LlmNormalizationRuntimeConfig
    from parser_normalizer.canonical_pipeline import normalize_with_sources
    from regions import enrich_questions

    extracted = LocalLayoutAdapter().extract(path)
    parsed, sources = normalize_with_sources(
        extracted.canonical_document,
        llm_runtime_config=LlmNormalizationRuntimeConfig(enabled=False),
    )
    payload = build_study_payload(parsed)
    enrich_questions(path, sources, payload)
    return payload


def main():
    pymupdf.TOOLS.mupdf_display_errors(False)
    pymupdf.TOOLS.mupdf_display_warnings(False)
    if len(sys.argv) == 3 and sys.argv[2] == "--native":
        bootstrap_parser_pythonpath()
        from graphics.native import describe

        request = json.loads(sys.stdin.buffer.read(131072))
        with pymupdf.open(sys.argv[1]) as pdf:
            if not pdf.is_pdf or pdf.needs_pass:
                raise ValueError("Invalid source document")
            print(json.dumps(describe(pdf, request), ensure_ascii=False))
    elif len(sys.argv) in (5, 7):
        sys.stdout.buffer.write(preview(sys.argv[1], int(sys.argv[2]), *map(float, sys.argv[3:])))
    elif len(sys.argv) == 3:
        sys.stdout.buffer.write(preview(sys.argv[1], int(sys.argv[2])))
    elif len(sys.argv) == 2:
        print(json.dumps(parse(sys.argv[1]), ensure_ascii=False))
    else:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
