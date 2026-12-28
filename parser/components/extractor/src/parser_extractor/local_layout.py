from __future__ import annotations

import os
from collections import defaultdict
from pathlib import Path

import pymupdf

from parser_contracts import (
    CanonicalBlock,
    CanonicalBoundingBox,
    CanonicalDocument,
    CanonicalPage,
    ExtractResult,
    ExtractorCapabilities,
    ExtractorDescriptor,
)

MAX_PAGES = 1500
MAX_CHARACTERS = 8_000_000
MAX_OCR_PAGES = 40


def _scan(page, words: list[tuple]) -> bool:
    if sum(len(w[4]) for w in words) >= 48 or not page.rect.get_area():
        return False
    return any(
        (pymupdf.Rect(image["bbox"]) & page.rect).get_area() > page.rect.get_area() * 0.65
        for image in page.get_image_info()
    )


def _lines(words: list[tuple]) -> list[tuple]:
    """Preserve physical lines, including aligned labels separated by wide gutters."""
    groups = defaultdict(list)
    for word in words:
        groups[word[5], word[6]].append(word)
    lines = []
    for group in groups.values():
        parts = []
        right = 0
        for x0, _, x1, _, token, *_ in group:
            if parts:
                parts.append("    " if x0 - right > 60 else " ")
            parts.append(token)
            right = x1
        lines.append(
            (
                min(w[0] for w in group),
                min(w[1] for w in group),
                max(w[2] for w in group),
                max(w[3] for w in group),
                "".join(parts),
            )
        )
    return lines


class LocalLayoutAdapter:
    """Read positioned text locally, with optional OCR for raster-only pages."""

    def __init__(self, tessdata: str | None = None):
        self.tessdata = tessdata or os.getenv("TESSDATA_PREFIX")
        self.descriptor = ExtractorDescriptor(
            name="local_layout",
            version="0.2.0",
            capabilities=ExtractorCapabilities(
                supports_layout=True, supports_ocr=bool(self.tessdata)
            ),
        )

    def extract(self, file_path: str, *, job_id: str | None = None) -> ExtractResult:
        pages = []
        characters = 0
        scanned = 0
        with pymupdf.open(file_path) as document:
            if not document.is_pdf or document.needs_pass or len(document) > MAX_PAGES:
                raise ValueError("Unsupported, encrypted or oversized PDF")
            for number, page in enumerate(document, 1):
                words = page.get_text("words")
                warnings = []
                if _scan(page, words):
                    if (
                        self.tessdata
                        and scanned < MAX_OCR_PAGES
                        and max(page.rect.width, page.rect.height) < 2000
                    ):
                        scanned += 1
                        try:
                            text = page.get_textpage_ocr(
                                language="eng+spa", dpi=180, full=True, tessdata=self.tessdata
                            )
                            words = page.get_text("words", textpage=text)
                            warnings.append("ocr" if words else "unreadable")
                        except (RuntimeError, ValueError):
                            warnings.append("unreadable")
                    else:
                        warnings.append("unreadable")
                characters += sum(len(w[4]) for w in words)
                if characters > MAX_CHARACTERS:
                    raise ValueError("PDF text limit exceeded")
                lines = _lines(words)
                reading_order = sorted(
                    range(len(lines)), key=lambda i: (round(lines[i][1] / 3), lines[i][0])
                )
                positions = {i: order for order, i in enumerate(reading_order)}
                blocks = [
                    CanonicalBlock(
                        block_id=f"p{number}-l{order}",
                        page_number=number,
                        reading_order=positions[order],
                        text=text,
                        bbox=CanonicalBoundingBox(x=x, y=y, width=r - x, height=b - y),
                        source_extractor_name=self.descriptor.name,
                        source_extractor_version=self.descriptor.version,
                    )
                    for order, (x, y, r, b, text) in enumerate(lines)
                    if text.strip()
                ]
                pages.append(
                    CanonicalPage(
                        page_number=number,
                        width=page.rect.width,
                        height=page.rect.height,
                        blocks=blocks,
                        warnings=warnings,
                    )
                )
        return ExtractResult(
            canonical_document=CanonicalDocument(
                source_name=Path(file_path).name, extractor=self.descriptor, pages=pages
            )
        )
