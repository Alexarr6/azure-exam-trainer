import re

from parser_contracts import ParseMetrics, ParsedDocument, ParsedOption, ParsedQuestion

QUESTION_RE = re.compile(r"(?im)^\s*(?:question\s+)?(?P<number>\d+)[\).:-]\s*(?P<body>.+)$")
OPTION_RE = re.compile(r"(?im)^\s*(?P<label>[A-D])[\).:-]\s*(?P<body>.+)$")
INLINE_OPTION_RE = re.compile(
    r"(?i)(?<!\w)(?P<label>[A-D])[\).:-]\s*(?P<body>.+?)(?=(?:\s+[A-D][\).:-]\s+)|(?:\s+(?:answer|correct\s+answer|explanation|references?|topic)\s*[:\-])|$)"
)
FINAL_ANSWER_RE = re.compile(r"(?im)^\s*(?:answer|correct\s+answer)\s*[:\-]\s*(?P<body>.+)$")
INLINE_FINAL_ANSWER_RE = re.compile(
    r"(?i)(?:^|\s)(?:answer|correct\s+answer)\s*[:\-]\s*(?P<body>[A-D](?:\s*[,/]\s*[A-D])*)"
)
EXPLANATION_RE = re.compile(
    r"(?is)(?:^|\n)explanation\s*[:\-]\s*(?P<body>.+?)(?=(?:\nreferences?\s*[:\-])|\Z)"
)
REFERENCES_RE = re.compile(
    r"(?is)(?:^|\n)references?\s*[:\-]\s*(?P<body>.+?)(?=(?:\ntopic\s*[:\-])|\Z)"
)
TOPIC_RE = re.compile(r"(?im)^\s*topic\s*[:\-]\s*(?P<body>.+)$")
TRAILING_VOTE_SUFFIX_RE = re.compile(
    r"\s+(?P<label>[A-D])\s*\(\s*\d+(?:\.\d+)?\s*%\s*\)\s*$",
    re.IGNORECASE,
)
METADATA_PREFIXES = ("explanation", "references", "topic")


def _is_metadata_line(line: str) -> bool:
    lowered = line.lower()
    return FINAL_ANSWER_RE.match(line) is not None or any(
        lowered.startswith(prefix) for prefix in METADATA_PREFIXES
    )


def _clean_option_text(text: str, label: str, extra_labels: set[str] | None = None) -> str:
    """Remove trailing ExamTopics-style vote artifacts from option display text."""
    artifact_labels = {label.strip().upper(), *(extra_labels or set())}
    match = TRAILING_VOTE_SUFFIX_RE.search(text)
    if match and match.group("label").upper() in artifact_labels:
        return text[: match.start()].strip()
    return text.strip()


def _extract_inline_options(lines: list[str]) -> list[ParsedOption]:
    candidate_lines = [line for line in lines if not _is_metadata_line(line)]
    inline_candidates = " ".join(candidate_lines)
    return [
        ParsedOption(
            label=option_match.group("label").upper(),
            text=_clean_option_text(
                option_match.group("body").strip(), option_match.group("label")
            ),
            display_order=order,
        )
        for order, option_match in enumerate(INLINE_OPTION_RE.finditer(inline_candidates), start=1)
    ]


def normalize_document(pages: list[dict[str, object]]) -> ParsedDocument:
    questions: list[ParsedQuestion] = []
    warnings: list[str] = []

    for page in pages:
        page_number = int(page["page_number"])
        text = str(page["text"])
        matches = list(QUESTION_RE.finditer(text))
        if not matches and text.strip():
            warnings.append(f"Page {page_number}: no question markers found")
            continue

        for position, match in enumerate(matches, start=1):
            start = match.start()
            end = matches[position].start() if position < len(matches) else len(text)
            chunk = text[start:end].strip()
            lines = [line.strip() for line in chunk.splitlines() if line.strip()]
            question_lines = [
                QUESTION_RE.sub(lambda question_match: question_match.group("body"), line, count=1)
                if index == 0
                else line
                for index, line in enumerate(lines)
            ]
            options: list[ParsedOption] = []
            for order, option_match in enumerate(OPTION_RE.finditer(chunk), start=1):
                options.append(
                    ParsedOption(
                        label=option_match.group("label"),
                        text=_clean_option_text(
                            option_match.group("body").strip(), option_match.group("label")
                        ),
                        display_order=order,
                    )
                )

            if not options:
                options = _extract_inline_options(lines[1:])

            if not options and lines:
                options = _extract_inline_options(lines)

            final_answer_match = FINAL_ANSWER_RE.search(chunk) or INLINE_FINAL_ANSWER_RE.search(
                chunk
            )
            explanation_match = EXPLANATION_RE.search(chunk)
            references_match = REFERENCES_RE.search(chunk)
            topic_match = TOPIC_RE.search(chunk)

            final_answer = final_answer_match.group("body").strip() if final_answer_match else None
            if final_answer:
                answer_labels = {
                    part.strip().upper()
                    for part in re.split(r"[,/ ]+", final_answer)
                    if part.strip()
                }
                options = [
                    option.model_copy(
                        update={
                            "text": _clean_option_text(
                                option.text, option.label, extra_labels=answer_labels
                            ),
                            "is_correct": option.label in answer_labels,
                        }
                    )
                    for option in options
                ]

            explanation = explanation_match.group("body").strip() if explanation_match else None
            references = []
            if references_match:
                references = [
                    item.strip(" -")
                    for item in references_match.group("body").splitlines()
                    if item.strip()
                ]

            confidence = 0.35
            if options:
                confidence += 0.2
            if final_answer:
                confidence += 0.2
            if explanation:
                confidence += 0.1
            if references:
                confidence += 0.05
            confidence = min(confidence, 0.99)

            if not options:
                warnings.append(
                    f"Page {page_number}: question {match.group('number')} has no options"
                )
                confidence = min(confidence, 0.4)

            questions.append(
                ParsedQuestion(
                    source_page=page_number,
                    source_ordinal=len(questions) + 1,
                    question_text=" ".join(
                        line
                        for line in question_lines
                        if not OPTION_RE.match(line)
                        and not _is_metadata_line(line)
                        and not line.startswith("-")
                        and line not in {option.text for option in options}
                    ),
                    options=options,
                    final_answer=final_answer,
                    explanation=explanation,
                    references=references,
                    parse_confidence=confidence,
                    needs_review=confidence < 0.85,
                    topic=topic_match.group("body").strip() if topic_match else None,
                )
            )

    return ParsedDocument(
        metrics=ParseMetrics(
            page_count=len(pages),
            question_count=len(questions),
            low_confidence_count=sum(1 for question in questions if question.needs_review),
            warnings=warnings,
            ocr_available=False,
        ),
        questions=questions,
    )
