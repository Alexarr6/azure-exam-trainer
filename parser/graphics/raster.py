"""Small, bounded raster operations for comparing printed form controls."""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import cached_property
from statistics import median
from typing import NamedTuple

import pymupdf

DARK = re.compile(rb"[\x00-\x9a]+")
MAX_PIXELS = 2_500_000


class Box(NamedTuple):
    left: int
    top: int
    right: int
    bottom: int

    @property
    def w(self):
        return self.right - self.left

    @property
    def h(self):
        return self.bottom - self.top

    @property
    def x(self):
        return (self.right + self.left) / 2

    @property
    def y(self):
        return (self.bottom + self.top) / 2

    def grow(self, offset):
        delta = round(offset)
        return Box(self.left - delta, self.top - delta, self.right + delta, self.bottom + delta)

    def union(self, other):
        return Box(
            min(self.left, other.left),
            min(self.top, other.top),
            max(self.right, other.right),
            max(self.bottom, other.bottom),
        )


@dataclass(frozen=True)
class Signature:
    aspect: float
    ink: set[int]
    detail: tuple[bytes, ...]
    background: int

    def _localized_change(self, other):
        """Check individual strokes that may disappear when comparing long lines at low resolution."""
        if not self.detail or len(self.detail) != len(other.detail):
            return False
        height = len(self.detail)
        width = min(len(self.detail[0]), len(other.detail[0]))
        if abs(len(self.detail[0]) - len(other.detail[0])) > height:
            return False
        first, last = width, -1
        total = 0
        for line, peer in zip(self.detail, other.detail):
            if line == peer and self.background == other.background:
                continue
            for x, (a, b) in enumerate(zip(line, peer)):
                if (a * 3 < self.background and b * 3 > 2 * other.background) or (
                    b * 3 < other.background and a * 3 > 2 * self.background
                ):
                    first = min(first, x)
                    last = max(last, x)
                    total += 1
        return total >= 3 and last - first + 1 <= min(width / 2, height * 2)

    def similarity(self, other):
        if not other or not self.ink or not other.ink or self._localized_change(other):
            return 0
        ratio = min(self.aspect, other.aspect) / max(self.aspect, other.aspect)
        return ratio * 2 * len(self.ink & other.ink) / (len(self.ink) + len(other.ink))


class Raster:
    def __init__(self, pixels):
        if not 0 < pixels.width * pixels.height <= MAX_PIXELS:
            raise ValueError("Image too large for verification")
        if pixels.alpha:
            pixels = pymupdf.Pixmap(pixels, 0)
        if pixels.n != 3:
            pixels = pymupdf.Pixmap(pymupdf.csRGB, pixels)
        self.w, self.h = pixels.width, pixels.height
        self.rgb = pixels.samples
        self.gray = pymupdf.Pixmap(pymupdf.csGRAY, pixels).samples

    def sketch(self):
        """Summarize blank ink coverage without reading any answer pixels."""
        gray = pymupdf.Pixmap(pymupdf.csGRAY, self.w, self.h, self.gray, False)
        sample = pymupdf.Pixmap(gray, 32, 24)
        return "".join(format(min(15, (255 - pixel) // 5), "x") for pixel in sample.samples)

    def clip(self, rect):
        return Box(
            max(0, rect.left), max(0, rect.top), min(self.w, rect.right), min(self.h, rect.bottom)
        )

    def location(self, rect):
        r = self.clip(rect)
        return [
            round(v, 6)
            for v in (r.left / self.w, r.top / self.h, r.right / self.w, r.bottom / self.h)
        ]

    def rows(self, rect):
        r = self.clip(rect)
        for y in range(r.top, r.bottom):
            yield self.gray[y * self.w + r.left : y * self.w + r.right]

    def ink(self, rect):
        return sum(m.end() - m.start() for row in self.rows(rect) for m in DARK.finditer(row))

    def color(self, rect):
        """Measure chromatic coverage without assuming an answer color."""
        r = self.clip(rect)
        if r.w <= 0 or r.h <= 0:
            return 0
        marked = 0
        for y in range(r.top, r.bottom):
            start = (y * self.w + r.left) * 3
            row = self.rgb[start : start + 3 * r.w]
            for a, b, c in zip(row[::3], row[1::3], row[2::3]):
                if max(a, b, c) - min(a, b, c) >= 20:
                    marked += 1
        return marked / (r.w * r.h)

    def signature(self, rect, *, trim_rules=False, relative=False):
        """Compare foreground shapes independent of page offset and image scale."""
        r = self.clip(rect)
        if r.w < 3 or r.h < 3:
            return None
        background = 255
        foreground = DARK
        if relative:
            sample = b"".join(self.rows(r))[:: max(1, r.w * r.h // 2048)]
            background = round(median(sample))
            cutoff = round(154 * background / 255)
            foreground = re.compile(rf"[\x00-\x{cutoff:02x}]+".encode("ascii"))
        ink = []
        for y, line in enumerate(self.rows(r)):
            for region in foreground.finditer(line):
                if trim_rules and region.end() - region.start() >= r.w * 0.6:
                    continue
                ink.append((region.start(), region.end(), y))
                if len(ink) > 30000:
                    return None
        if not ink:
            return None
        left = min(i[0] for i in ink)
        width = max(i[1] for i in ink) - left
        top = ink[0][2]
        height = ink[-1][2] - top + 1
        if width < 3 or height < 3:
            return None
        cells = set()
        for x, end, y in ink:
            start = (x - left) * 60 // width
            last = ((end - left) * 60 - 1) // width
            for line in range((y - top) * 10 // height, ((y - top + 1) * 10 - 1) // height + 1):
                cells.update(range(60 * line + start, 60 * line + last + 1))
        detail = ()
        if width > 60 and height * width <= 150_000:
            edge = r.left + left
            start = r.top + top
            detail = tuple(self.rows(Box(edge, start, edge + width, start + height)))
        return Signature(width / height, cells, detail, background)

    @cached_property
    def components(self):
        return self.connected(DARK)

    def connected(self, ink):
        """Label 8-connected ink by joining neighboring row spans with bounded work."""
        parents = []
        boxes = []
        previous = []

        def root(i):
            while parents[i] != i:
                parents[i] = parents[parents[i]]
                i = parents[i]
            return i

        for y in range(self.h):
            runs = []
            offset = 0
            for match in ink.finditer(self.gray, y * self.w, (y + 1) * self.w):
                left, right = match.start() - y * self.w, match.end() - y * self.w
                while offset < len(previous) and previous[offset][1] < left:
                    offset += 1
                current = None
                box = Box(left, y, right, y + 1)
                i = offset
                while i < len(previous) and previous[i][0] <= right:
                    other = root(previous[i][2])
                    if current is None:
                        current = other
                    elif current != other:
                        parents[other] = current
                        box = box.union(boxes[other])
                    i += 1
                if current is None:
                    current = len(boxes)
                    if current > 15000:
                        return []
                    boxes.append(box)
                    parents.append(current)
                else:
                    boxes[current] = boxes[current].union(box)
                runs.append((left, right, current))
            previous = runs
        return [box for i, box in enumerate(boxes) if parents[i] == i]


def similar(a, b, minimum=0.76):
    return bool(a and b and a.similarity(b) >= minimum)
