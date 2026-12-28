"""Measure extraction coverage locally. This is not a test of answer correctness."""

import csv
import sys
import time
from pathlib import Path

from study import parse


def measure(directory: Path):
    writer = csv.writer(sys.stdout)
    writer.writerow(
        [
            "index",
            "pages",
            "questions",
            "graded",
            "review",
            "open_answers",
            "missing_key",
            "seconds",
        ]
    )
    for index, path in enumerate(sorted(directory.glob("*.pdf")), 1):
        start = time.monotonic()
        result = parse(str(path))
        questions = result["questions"]
        review = sum(question["needsReview"] for question in questions)
        writer.writerow(
            [
                index,
                result["metrics"]["pageCount"],
                len(questions),
                len(questions) - review,
                review,
                sum(bool(q["finalAnswer"]) and not q["options"] for q in questions),
                sum(not q["finalAnswer"] for q in questions),
                round(time.monotonic() - start, 2),
            ]
        )


if __name__ == "__main__":
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        raise SystemExit("Usage: python parser/benchmark.py <private-directory>")
    measure(Path(sys.argv[1]))
