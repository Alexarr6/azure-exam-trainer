from pathlib import Path

import fitz


def extract_pages(file_path: str) -> list[dict[str, object]]:
    pages: list[dict[str, object]] = []
    with fitz.open(file_path) as document:
        for index, page in enumerate(document, start=1):
            blocks = page.get_text("blocks")
            ordered_blocks = sorted(blocks, key=lambda item: (item[1], item[0]))
            text = "\n".join(block[4].strip() for block in ordered_blocks if str(block[4]).strip())
            pages.append(
                {
                    "page_number": index,
                    "text": text,
                    "block_count": len(ordered_blocks),
                    "source_name": Path(file_path).name,
                }
            )
    return pages
