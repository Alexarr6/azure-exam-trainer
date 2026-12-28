"""Read bounded card captions locally when two printed labels look alike."""

from __future__ import annotations

import pymupdf

from .raster import similar


def captions(pairs, tessdata, budget):
    if not tessdata or not budget or budget.regions <= 0:
        return []
    boxes = [(image, rect.grow(-max(3, round(rect.h * 0.10)))) for image, rect in pairs]
    width = max(r.w for _, r in boxes) + 28
    stride = max(r.h for _, r in boxes) + 24
    height = stride * len(boxes)
    cost = width * height * 7
    if cost > min(budget.pixels, 12_000_000) or min(min(r.w, r.h) for _, r in boxes) < 5:
        return []
    budget.regions -= 1
    budget.pixels -= cost
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=width, height=height)
        for i, (image, rect) in enumerate(boxes):
            data = b"".join(image.rows(rect))
            pix = pymupdf.Pixmap(pymupdf.csGRAY, rect.w, rect.h, data, False)
            top = i * stride + 12
            page.insert_image(pymupdf.Rect(12, top, 12 + rect.w, top + rect.h), pixmap=pix)
        text = page.get_textpage_ocr(language="eng+spa", dpi=180, full=True, tessdata=tessdata)
        labels = [[] for _ in boxes]
        for _, top, _, bottom, word, *_ in page.get_text("words", textpage=text, sort=True):
            i = int((top + bottom) / 2 / stride)
            if not 0 <= i < len(labels) or top < stride * i or bottom > stride * (i + 1):
                return []
            labels[i].append(word)
        return [" ".join(words) for words in labels]


def reconcile(labels, targets, keys, readings):
    """Use a unique literal match only with corroborating ink and no contrary mark."""
    if len(readings) != len(labels) + len(targets) or not all(readings):
        return []
    printed = readings[: len(labels)]
    if len(set(printed)) != len(printed):
        return []
    confirmed = []
    for target, key, text in zip(targets, keys, readings[len(labels) :], strict=True):
        if text in printed:
            index = printed.index(text)
            if key is not None and index != key:
                return []
            if not similar(labels[index], target, 0.70):
                return []
            confirmed.append(index)
        elif key is not None:
            confirmed.append(key)
        else:
            return []
    return confirmed
