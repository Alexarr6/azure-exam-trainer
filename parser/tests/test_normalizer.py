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
