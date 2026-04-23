from parser_normalizer import normalize_document


def test_normalize_document_extracts_question_parts() -> None:
    pages = [
        {
            "page_number": 1,
            "text": """1. What should you configure first?\nA. Azure Policy\nB. Resource Group\nC. Virtual Network\nD. Storage Account\nAnswer: B\nExplanation: Resource groups provide the logical container.\nReferences:\n- https://learn.microsoft.com/azure/azure-resource-manager/management/overview\nTopic: Governance""",
        }
    ]

    parsed = normalize_document(pages)

    assert parsed.metrics.question_count == 1
    assert parsed.questions[0].final_answer == "B"
    assert parsed.questions[0].options[1].is_correct is True
    assert parsed.questions[0].references == [
        "https://learn.microsoft.com/azure/azure-resource-manager/management/overview"
    ]
    assert parsed.questions[0].topic == "Governance"


def test_normalize_document_extracts_inline_options_when_lines_are_flattened() -> None:
    pages = [
        {
            "page_number": 1,
            "text": """1. You need to choose a service. A. Azure Policy B. Resource Group C. Virtual Network D. Storage Account Answer: B""",
        }
    ]

    parsed = normalize_document(pages)

    assert parsed.metrics.question_count == 1
    assert [option.label for option in parsed.questions[0].options] == ["A", "B", "C", "D"]
    assert [option.text for option in parsed.questions[0].options] == [
        "Azure Policy",
        "Resource Group",
        "Virtual Network",
        "Storage Account",
    ]
    assert parsed.questions[0].final_answer == "B"
    assert parsed.questions[0].options[1].is_correct is True


def test_normalize_document_keeps_questions_without_options_reviewable() -> None:
    pages = [
        {
            "page_number": 2,
            "text": """12. You need to choose the right service for the workload.\nAnswer: C""",
        }
    ]

    parsed = normalize_document(pages)

    assert parsed.metrics.question_count == 1
    assert parsed.metrics.warnings == ["Page 2: question 12 has no options"]
    assert parsed.questions[0].options == []
    assert parsed.questions[0].needs_review is True
    assert parsed.questions[0].parse_confidence == 0.4
