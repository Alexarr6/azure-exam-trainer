import json
import sys

from parser_extractor import (
    ExtractorConfigurationError,
    UnsupportedExtractorError,
    build_extractor,
)
from parser_normalizer import normalize_canonical_document

USAGE = (
    "Usage: python -m parser_cli.main <pdf-path> [--extractor=<name>]\n"
    "Supported extractors: legacy_pymupdf_text, azure_document_intelligence"
)


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit(USAGE)

    file_path = sys.argv[1]
    requested_extractor = _parse_extractor_arg(sys.argv[2:])

    try:
        extractor = build_extractor(requested_name=requested_extractor)
    except (UnsupportedExtractorError, ExtractorConfigurationError) as exc:
        raise SystemExit(str(exc)) from exc

    parsed = normalize_canonical_document(extractor.extract(file_path).canonical_document)
    sys.stdout.write(
        json.dumps(
            {
                "parserVersion": parsed.parser_version,
                "metrics": {
                    "pageCount": parsed.metrics.page_count,
                    "questionCount": parsed.metrics.question_count,
                    "lowConfidenceCount": parsed.metrics.low_confidence_count,
                    "warnings": parsed.metrics.warnings,
                    "ocrAvailable": parsed.metrics.ocr_available,
                },
                "questions": [
                    {
                        "sourcePage": question.source_page,
                        "sourceOrdinal": question.source_ordinal,
                        "questionText": question.question_text,
                        "options": [
                            {
                                "label": option.label,
                                "text": option.text,
                                "isCorrect": option.is_correct,
                                "displayOrder": option.display_order,
                            }
                            for option in question.options
                        ],
                        "finalAnswer": question.final_answer,
                        "explanation": question.explanation,
                        "references": question.references,
                        "parseConfidence": question.parse_confidence,
                        "needsReview": question.needs_review,
                        "topic": question.topic,
                    }
                    for question in parsed.questions
                ],
            }
        )
    )
    return 0


def _parse_extractor_arg(args: list[str]) -> str | None:
    for arg in args:
        if arg.startswith("--extractor="):
            return arg.split("=", 1)[1]
    return None


if __name__ == "__main__":
    raise SystemExit(main())
