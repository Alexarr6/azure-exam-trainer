from pathlib import Path

import fitz

from parser_contracts import (
    CanonicalBlock,
    CanonicalDocument,
    CanonicalPage,
    ExtractResult,
    ExtractorCapabilities,
    ExtractorDescriptor,
)


class LegacyPyMuPDFTextAdapter:
    """Legacy baseline adapter kept only for diagnostics and regression comparison."""

    descriptor = ExtractorDescriptor(
        name="legacy_pymupdf_text",
        version="0.1.0",
        capabilities=ExtractorCapabilities(
            supports_ocr=False,
            supports_layout=False,
            supports_native_text=True,
            supports_remote_processing=False,
        ),
    )

    def extract(self, file_path: str, *, job_id: str | None = None) -> ExtractResult:
        pages: list[CanonicalPage] = []
        source_name = Path(file_path).name

        with fitz.open(file_path) as document:
            for index, page in enumerate(document, start=1):
                blocks = page.get_text("blocks")
                ordered_blocks = sorted(blocks, key=lambda item: (item[1], item[0]))
                canonical_blocks = [
                    CanonicalBlock(
                        block_id=f"p{index}-b{block_index}",
                        page_number=index,
                        reading_order=block_index,
                        text=str(block[4]).strip(),
                        source_extractor_name=self.descriptor.name,
                        source_extractor_version=self.descriptor.version,
                        raw_ref=f"blocks[{block_index}]",
                    )
                    for block_index, block in enumerate(ordered_blocks)
                    if str(block[4]).strip()
                ]
                pages.append(
                    CanonicalPage(
                        page_number=index,
                        width=float(page.rect.width),
                        height=float(page.rect.height),
                        blocks=canonical_blocks,
                    )
                )

        return ExtractResult(
            canonical_document=CanonicalDocument(
                source_name=source_name,
                extractor=self.descriptor,
                pages=pages,
            )
        )
