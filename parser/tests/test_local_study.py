from pathlib import Path

import pymupdf
import pytest

from parser_contracts import CanonicalBlock, CanonicalDocument, CanonicalPage, ExtractorDescriptor
from parser_extractor import build_extractor
from parser_normalizer import normalize_canonical_document


def parse(*pages):
    document = CanonicalDocument(
        source_name="unrelated.pdf",
        extractor=ExtractorDescriptor(name="fixture", version="1"),
        pages=[
            CanonicalPage(
                page_number=n,
                blocks=[
                    CanonicalBlock(
                        block_id=str(n),
                        page_number=n,
                        reading_order=0,
                        text=body,
                        source_extractor_name="fixture",
                        source_extractor_version="1",
                    )
                ],
            )
            for n, body in enumerate(pages, 1)
        ],
    )
    return normalize_canonical_document(document).questions


@pytest.mark.parametrize(
    "heading", ["Question: 18", "Q.18", "PREGUNTA Nº 18", "18 )", "18.", "(18)", "Q18:"]
)
@pytest.mark.parametrize(
    "key", ["Answer: A,E", "Correct Answer: EA", "Respuesta correcta: E y A", "Answers: A / E"]
)
def test_split_and_inline_multiple_answers(heading, key):
    questions = parse(
        f"{heading} Select two colors.\nA. Orange B. Round C. Oval D. Square E. Teal\n{key}\nExplanation: A. This is a reason."
    )
    assert len(questions) == 1
    question = questions[0]
    assert question.question_text == "Select two colors."
    assert [o.text for o in question.options] == ["Orange", "Round", "Oval", "Square", "Teal"]
    assert [o.label for o in question.options if o.is_correct] == ["A", "E"]
    assert question.explanation == "A. This is a reason."
    assert not question.needs_review


def test_numeric_facts_do_not_create_questions():
    questions = parse(
        "Question #1\n10.0.0.0/8 is the network.\n2025 marks the launch.\n1. First step\n2. Next step\nChoose an action.\nA. Try\nB. Wait\nAnswer: B"
    )
    assert len(questions) == 1
    assert "2025" in questions[0].question_text
    assert not parse("10.0.0.0/8\n2024-01-03\nPage 2 of 9\n3/9")


def test_separate_key_and_wrapped_options():
    q1, q2 = parse(
        "1. Which is a fruit?\nA. Red",
        "apple\nB. Lake\n2. Which is a number?\nA. Leaf\nB. Three\nAnswer key\n1. A    2. B",
    )
    assert [q1.source_page, q2.source_page] == [1, 2]
    assert q1.options[0].text == "Red apple"
    assert [q1.final_answer, q2.final_answer] == ["A", "B"]


def test_open_answer_and_unmarked_choice_are_never_graded():
    q1, q2 = parse("1 ) Describe the trip.\n=> Travel by rail\n2 ) Where?\nA. East\nB. West")
    assert q1.final_answer == "Travel by rail"
    assert not q1.options
    assert q1.needs_review and q2.needs_review
    assert not any(o.is_correct for o in q2.options)


@pytest.mark.parametrize(
    "extra", ["Answer: Z", "Answer: C", "Answer: A\nAnswer: B", "Answer: A and B\nAnswer key\n1: B"]
)
def test_never_grade_unknown_or_conflicting_key(extra):
    q = parse(f"Q1 Choose.\nA. Alpha\nB. Beta\n{extra}")[0]
    assert q.needs_review
    assert not any(o.is_correct for o in q.options)


def test_disjoint_or_repeated_letters_require_review():
    for row in ("C. Blue", "A. Blue"):
        [q] = parse(f"Q1 Color?\nA. White\n{row}\nAnswer: A")
        assert q.needs_review


def test_unmarked_questions_and_spanish_sections():
    first, second = parse(
        "¿Cuánto es dos por dos?\nA) Cuatro\nB) Seis\nRespuesta: A\nExplicación: Dos pares.\n¿Color del sol?\nA) Verde\nB) Amarillo\nRespuesta: B"
    )
    assert first.explanation == "Dos pares."
    assert second.options[1].is_correct


def test_visual_inputs_and_uncertain_cardinality_are_flagged():
    visual, partial = parse(
        "Question 1 See the following table.\nA. Yes\nB. No\nAnswer: A\nQuestion 2 Select two colors.\nA. Blue\nB. Teal\nAnswer: B"
    )
    assert visual.needs_review and partial.needs_review
    assert "visual-context" in [reason.code for reason in visual.confidence_reasons]
    assert "selection-count" in [reason.code for reason in partial.confidence_reasons]


def test_empty_fragment_cannot_break_the_rest_of_an_import():
    [q] = parse("Q5\nQ6\nWhich shape?\nA. Circle\nB. Gold\nAnswer: A")
    assert q.source_ordinal == 1
    assert q.final_answer == "A"


def test_discussion_painted_under_question_is_excluded(tmp_path: Path):
    path = tmp_path / "overlay.pdf"
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((32, 52), "upvoted 12 times\nThis comment is not an option.\nAnswer: B")
        page.insert_text(
            (32, 38), "Question: 21\nWhich shape is round?\nA. Circle\nB. Square\nCorrect Answer: A"
        )
        page.insert_text((32, 190), "Community vote distribution\nA (100%)\nComments go here.")
        pdf.save(path)
    extracted = build_extractor(requested_name="local_layout").extract(str(path))
    [q] = normalize_canonical_document(extracted.canonical_document).questions
    assert q.question_text == "Which shape is round?"
    assert [o.text for o in q.options] == ["Circle", "Square"]
    assert q.final_answer == "A"
    assert not q.explanation


def test_inline_terminal_key_can_label_multiple_questions():
    first, second = parse(
        "1. ¿Cuál es un animal?\nA. Oso\nB. Mesa\n2. Elige dos colores.\nA. Rojo\nB. Cielo\nC. Verde\nClave de respuestas: 1-A, 2. A,C"
    )
    assert [first.final_answer, second.final_answer] == ["A", "A,C"]
    assert not first.needs_review and not second.needs_review


def test_repeated_option_text_must_agree_with_the_key():
    correct, inconsistent, ambiguous = parse(
        "Q1. Which is a fruit?\nA. Plum\nB. Sky\nAnswer: A. Plum\nQ2. Choose.\nA. Tea\nB. Milk\nAnswer: A) Milk\nQ3. Choose a letter.\nA. B\nB. D\nAnswer: B"
    )
    assert correct.final_answer == "A" and not correct.needs_review
    assert all(q.needs_review and not q.final_answer for q in (inconsistent, ambiguous))


def test_a_numbered_list_alone_does_not_make_a_quiz():
    assert not parse("1. Find a pan.\n2. Heat the oil.\n3. Add vegetables.")


@pytest.mark.parametrize(
    "tail",
    [
        "Select two answers.",
        "Choose exactly two.",
        "(Select the two correct options.)",
        "Elige dos respuestas.",
        "Seleccione 2 opciones.",
        "Marca las dos respuestas correctas.",
        "Elija dos.",
    ],
)
def test_trailing_instruction_must_agree_with_the_key(tail):
    item = f"Q1 Which vegetables go in the soup?\nA. Beet\nB. Carrot\nC. Pear\n{tail}\n"
    partial = parse(item + "Answer: A")[0]
    assert partial.needs_review
    assert "selection-count" in {r.code for r in partial.confidence_reasons}
    complete = parse(item + "Answer: A, B")[0]
    assert not complete.needs_review
    assert complete.question_text.endswith(tail)
    assert [o.text for o in complete.options] == ["Beet", "Carrot", "Pear"]


def test_keep_wrapped_option_text_and_explanations_out_of_selection_instructions():
    [item] = parse(
        "Q1 What should the observer do?\nA. Wait\nB. Select two answers.\nC. Ask the clerk to"
        "\nchoose two chairs for the room.\nAnswer: A\nExplanation: Choose two options."
    )
    assert not item.needs_review
    assert item.options[1].text == "Select two answers."
    assert item.options[2].text == "Ask the clerk to choose two chairs for the room."
    assert item.question_text == "What should the observer do?"


def test_parenthesized_arity_appended_to_inline_choices_is_checked():
    [item] = parse("Q1 Which plants need water?\nA. Basil B. Mint C. Oak (choose two)\nAnswer: A")
    assert item.needs_review
    assert item.options[-1].text == "Oak"
