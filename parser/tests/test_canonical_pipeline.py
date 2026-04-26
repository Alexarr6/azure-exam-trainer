from parser_contracts import CanonicalBlock, CanonicalDocument, CanonicalPage, ExtractorDescriptor
from parser_extractor import LegacyPyMuPDFTextAdapter
from parser_normalizer import normalize_canonical_document


def test_normalize_canonical_document_segments_and_assembles_question() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question 7 What should you configure first?"),
                    _block(1, 1, "A. Azure Policy"),
                    _block(1, 2, "B. Resource Group"),
                    _block(1, 3, "Answer: B"),
                    _block(1, 4, "Explanation: Resource groups provide the logical container."),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 1
    assert parsed.questions[0].question_text == "What should you configure first?"
    assert [option.label for option in parsed.questions[0].options] == ["A", "B"]
    assert parsed.questions[0].options[1].is_correct is True
    assert parsed.questions[0].final_answer == "B"
    assert parsed.questions[0].confidence_reasons[0].code == "stem-present"
    assert parsed.decision is not None
    assert parsed.decision.status == "completed"


def test_normalize_canonical_document_groups_wrapped_option_lines_and_filters_chrome() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Community vote distribution A (100%)", role="footer"),
                    _block(1, 1, "1. You need to choose a storage option."),
                    _block(1, 2, "A. Azure Blob"),
                    _block(1, 3, "Storage"),
                    _block(1, 4, "B. Azure Virtual Machines"),
                    _block(1, 5, "Answer: A"),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 1
    assert parsed.questions[0].options[0].text == "Azure Blob Storage"
    assert parsed.questions[0].question_text == "You need to choose a storage option."
    assert all("Community vote distribution" not in warning for warning in parsed.metrics.warnings)


def test_normalize_canonical_document_strips_vote_suffixes_from_wrapped_options() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question #1 Topic 1"),
                    _block(1, 1, "Should you disable public access?"),
                    _block(1, 2, "A. Yes A (100%)"),
                    _block(1, 3, "B. No B (0%)"),
                    _block(1, 4, "Answer: A"),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert [option.text for option in parsed.questions[0].options] == ["Yes", "No"]
    assert parsed.questions[0].final_answer == "A"
    assert parsed.questions[0].options[0].is_correct is True


def test_normalize_canonical_document_keeps_non_trailing_percentage_option_text() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question 9 Choose the correct storage statement."),
                    _block(1, 1, "A. Tier A keeps 99.9% availability for standard workloads"),
                    _block(1, 2, "B. Plan B supports 80% internal traffic by default"),
                    _block(1, 3, "Answer: A"),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.questions[0].options[0].text == (
        "Tier A keeps 99.9% availability for standard workloads"
    )
    assert parsed.questions[0].options[1].text == "Plan B supports 80% internal traffic by default"


def test_normalize_canonical_document_filters_recurrent_chrome_and_handles_multipage_continuation() -> (
    None
):
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                height=1000,
                blocks=[
                    _block(1, 0, "Exam AZ-204", role="header"),
                    _block(1, 1, "Question 12 You need to enable platform-"),
                    _block(1, 2, "managed identities for the app."),
                    _block(1, 3, "A. Assign a system-managed"),
                    _block(1, 4, "identity"),
                    _block(1, 5, "1/2", role="footer"),
                ],
            ),
            CanonicalPage(
                page_number=2,
                height=1000,
                blocks=[
                    _block(2, 0, "Exam AZ-204", role="header"),
                    _block(2, 1, "B. Rotate the storage account keys"),
                    _block(2, 2, "Answer: A"),
                    _block(2, 3, "Most Voted"),
                    _block(2, 4, "2/2", role="footer"),
                ],
            ),
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 1
    assert (
        parsed.questions[0].question_text
        == "You need to enable platform-managed identities for the app."
    )
    assert parsed.questions[0].options[0].text == "Assign a system-managed identity"
    assert parsed.questions[0].options[1].text == "Rotate the storage account keys"
    assert all("Exam AZ-204" not in warning for warning in parsed.metrics.warnings)
    assert any(
        reason.code == "multi-block-evidence" for reason in parsed.questions[0].confidence_reasons
    )


def test_normalize_canonical_document_filters_page_count_date_time_chrome() -> None:
    document = CanonicalDocument(
        source_name="az_104_sample_10p.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "/19/23, 8:47 AM"),
                    _block(1, 1, "Question 1 Which service should you use?"),
                    _block(1, 2, "A. Azure Policy"),
                    _block(1, 3, "B. Azure Monitor"),
                    _block(1, 4, "Answer: B"),
                ],
            ),
            CanonicalPage(
                page_number=2,
                blocks=[
                    _block(2, 0, "/19/23, 8:47 AM"),
                    _block(2, 1, "Question 2 Which identity feature should you configure?"),
                    _block(2, 2, "A. Managed identity"),
                    _block(2, 3, "B. Public IP address"),
                    _block(2, 4, "Answer: A"),
                ],
            ),
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 2
    assert [question.question_text for question in parsed.questions] == [
        "Which service should you use?",
        "Which identity feature should you configure?",
    ]
    assert all("/19/23" not in question.question_text for question in parsed.questions)
    assert all("/19/23" not in warning for warning in parsed.metrics.warnings)


def test_normalize_canonical_document_accepts_real_world_question_markers() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question #1 Topic 1", role="header"),
                    _block(1, 1, "Your company needs a new landing zone."),
                    _block(1, 2, "A. Azure Policy"),
                    _block(1, 3, "B. Management Group"),
                    _block(1, 4, "Answer: B"),
                    _block(1, 5, "Question 2"),
                    _block(1, 6, "Which service should you configure next?"),
                    _block(1, 7, "A. Key Vault"),
                    _block(1, 8, "B. Cost Management"),
                    _block(1, 9, "Answer: A"),
                    _block(1, 10, "Q3"),
                    _block(1, 11, "Select the correct identity feature."),
                    _block(1, 12, "A. Managed identity"),
                    _block(1, 13, "B. Local admin"),
                    _block(1, 14, "Answer: A"),
                    _block(1, 15, "Topic 1 Question #7"),
                    _block(1, 16, "Choose the best backup option."),
                    _block(1, 17, "A. Recovery Services vault"),
                    _block(1, 18, "B. Network watcher"),
                    _block(1, 19, "Answer: A"),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 4
    assert [question.question_text for question in parsed.questions] == [
        "Your company needs a new landing zone.",
        "Which service should you configure next?",
        "Select the correct identity feature.",
        "Choose the best backup option.",
    ]
    assert [question.final_answer for question in parsed.questions] == ["B", "A", "A", "A"]
    assert not any(
        "ignored block before first question marker: Your company needs a new landing zone."
        in warning
        for warning in parsed.metrics.warnings
    )


def test_normalize_canonical_document_warns_for_unmatched_blocks_before_question() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[_block(1, 0, "Preface text"), _block(1, 1, "1. Actual question")],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.warnings[0].startswith(
        "Page 1: ignored block before first question marker"
    )


def test_normalize_canonical_document_keeps_content_after_header_question_marker() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=ExtractorDescriptor(name="azure_document_intelligence", version="0.1.0"),
        pages=[
            CanonicalPage(
                page_number=1,
                blocks=[
                    _block(1, 0, "Question #1", role="header"),
                    _block(1, 1, "Content immediately after the label."),
                    _block(1, 2, "A. First option"),
                    _block(1, 3, "B. Second option"),
                ],
            )
        ],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 1
    assert parsed.questions[0].question_text == "Content immediately after the label."
    assert not any(
        "ignored block before first question marker: Content immediately after the label."
        in warning
        for warning in parsed.metrics.warnings
    )


def test_normalize_canonical_document_marks_failed_when_no_questions_are_normalized() -> None:
    document = CanonicalDocument(
        source_name="sample.pdf",
        extractor=LegacyPyMuPDFTextAdapter.descriptor,
        pages=[CanonicalPage(page_number=1, blocks=[_block(1, 0, "Preface only")])],
    )

    parsed = normalize_canonical_document(document)

    assert parsed.metrics.question_count == 0
    assert parsed.decision is not None
    assert parsed.decision.status == "failed"
    assert parsed.decision.reasons[0].code == "no-questions-normalized"


def _block(
    page_number: int, reading_order: int, text: str, *, role: str = "body"
) -> CanonicalBlock:
    descriptor = LegacyPyMuPDFTextAdapter.descriptor
    return CanonicalBlock(
        block_id=f"p{page_number}-b{reading_order}",
        page_number=page_number,
        reading_order=reading_order,
        text=text,
        role=role,
        source_extractor_name=descriptor.name,
        source_extractor_version=descriptor.version,
    )
