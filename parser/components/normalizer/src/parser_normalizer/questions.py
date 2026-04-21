import re

from parser_contracts import ParseMetrics, ParsedDocument, ParsedOption, ParsedQuestion

QUESTION_RE = re.compile(r"(?im)^\s*(?:question\s+)?(?P<number>\d+)[\).:-]\s*(?P<body>.+)$")
OPTION_RE = re.compile(r"(?im)^\s*(?P<label>[A-D])[\).:-]\s*(?P<body>.+)$")
FINAL_ANSWER_RE = re.compile(r"(?im)^\s*answer\s*[:\-]\s*(?P<body>.+)$")
EXPLANATION_RE = re.compile(
    r"(?is)(?:^|\n)explanation\s*[:\-]\s*(?P<body>.+?)(?=(?:\nreferences?\s*[:\-])|\Z)"
)
REFERENCES_RE = re.compile(
    r"(?is)(?:^|\n)references?\s*[:\-]\s*(?P<body>.+?)(?=(?:\ntopic\s*[:\-])|\Z)"
)
TOPIC_RE = re.compile(r"(?im)^\s*topic\s*[:\-]\s*(?P<body>.+)$")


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
                        text=option_match.group("body").strip(),
                        display_order=order,
                    )
                )

            final_answer_match = FINAL_ANSWER_RE.search(chunk)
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
                    option.model_copy(update={"is_correct": option.label in answer_labels})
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

            confidence = 0.45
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

            questions.append(
                ParsedQuestion(
                    source_page=page_number,
                    source_ordinal=len(questions) + 1,
                    question_text=" ".join(
                        line
                        for line in question_lines
                        if not OPTION_RE.match(line)
                        and not FINAL_ANSWER_RE.match(line)
                        and not line.lower().startswith("explanation")
                        and not line.lower().startswith("references")
                        and not line.lower().startswith("topic")
                        and not line.startswith("-")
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
