import json
import sys

from parser_extractor import extract_pages
from parser_normalizer import normalize_document


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python -m parser_cli.main <pdf-path>")

    parsed = normalize_document(extract_pages(sys.argv[1]))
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


if __name__ == "__main__":
    raise SystemExit(main())
