from pathlib import Path

import pymupdf
import pytest

from study import parse, preview


def create_assignment(directory: Path) -> Path:
    path = directory / "assignment.pdf"
    with pymupdf.open() as pdf:
        pdf.new_page().insert_text(
            (54, 95),
            "1. Which number is even?\nA) One\nB) Two\n2. Select two shapes.\nA) Triangle",
        )
        pdf.new_page().insert_text(
            (54, 95), "B) Lime\nC) Square\n3. Describe an example of a fruit.\n=> Plum"
        )
        pdf.new_page().insert_text((54, 95), "Answer key\n1. B\n2. A,C")
        pdf.save(path)
    return path


def test_upload_runs_without_a_network_or_artifacts(tmp_path, monkeypatch):
    def offline(*args, **kwargs):
        raise AssertionError("Unexpected network access")

    monkeypatch.setattr("socket.socket.connect", offline)
    path = create_assignment(tmp_path)
    payload = parse(str(path))
    assert payload["metrics"]["pageCount"] == 3
    first, second, third = payload["questions"]
    assert [q["sourcePage"] for q in (first, second, third)] == [1, 1, 2]
    assert [q["finalAnswer"] for q in (first, second, third)] == ["B", "A,C", "Plum"]
    assert [q["needsReview"] for q in (first, second, third)] == [False, False, True]
    assert [opt["isCorrect"] for opt in second["options"]] == [True, False, True]
    assert set(tmp_path.iterdir()) == {path}


def test_previews_are_bounded_and_pages_are_one_based(tmp_path):
    path = create_assignment(tmp_path)
    jpeg = preview(str(path), 2)
    assert jpeg.startswith(b"\xff\xd8")
    pixmap = pymupdf.Pixmap(jpeg)
    assert max(pixmap.width, pixmap.height) <= 1651
    for invalid in [0, -1, 4]:
        with pytest.raises(ValueError):
            preview(str(path), invalid)


def test_locked_documents_are_rejected_without_a_password_prompt(tmp_path):
    path = tmp_path / "locked.pdf"
    with pymupdf.open() as pdf:
        pdf.new_page()
        pdf.save(path, encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw="owner", user_pw="reader")
    with pytest.raises(ValueError):
        parse(str(path))
    with pytest.raises(ValueError):
        preview(str(path), 1)
