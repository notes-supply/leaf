# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.69.1", "brotli==1.2.1"]
# ///
"""
Draws the bold m (`src/fonts/minecraft-bold-m.woff2`), a font of one glyph that `kit.css` sets over
the m of Minecraft Bold.

Minecraft Bold's m is the regular m drawn twice a pixel apart, so its notches fill in and it reads
as n ("The Naneless Anomaly"). The font is not ours to change (`FONT_NOTICE.txt`), so this is a
glyph of our own on the same grid, ten pixels to the em: three stems, one pixel, two, one, with a
pixel between. Three stems of two pixels need seven, and the bold m has six and a pixel of space
after it, as every letter of the face has; seven would run into the next letter.

Its advance, and every line metric, are read from Minecraft Bold, so no line of text is a pixel
wider or taller for it, and the script stops if what it wrote differs. The same tools give the same
bytes:

    uv run packages/kit/tools/bold-m.py

(or `pip install fonttools==4.69.1 brotli==1.2.1` and `python3 packages/kit/tools/bold-m.py`).
"""

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parent.parent / "src" / "fonts"
BOLD = FONTS / "minecraft-bold.woff2"
OUT = FONTS / "minecraft-bold-m.woff2"

# The glyph, top row first, its bottom row on the baseline; "#" is a pixel of ink. Five rows is the
# face's x-height. The top runs over the left two stems and stops short of the right one, as the
# shoulder of Minecraft Bold's n does.
M = [
    "#####.",
    "#.##.#",
    "#.##.#",
    "#.##.#",
    "#.##.#",
]
PIXEL = 100  # font units to one pixel: ten to the em of 1000
# 2026-12-05 00:00 UTC in the font's clock (seconds since 1904), so the file is the same every time.
DRAWN = 3847910400


def edges(rows: list[str]) -> set[tuple[tuple[int, int], tuple[int, int]]]:
    """Each pixel's four sides, anticlockwise with y up; a side two pixels share cancels out."""
    out: set[tuple[tuple[int, int], tuple[int, int]]] = set()
    for i, row in enumerate(rows):
        y = (len(rows) - 1 - i) * PIXEL
        for col, ink in enumerate(row):
            if ink != "#":
                continue
            x = col * PIXEL
            corners = [(x, y), (x + PIXEL, y), (x + PIXEL, y + PIXEL), (x, y + PIXEL)]
            for a, b in zip(corners, corners[1:] + corners[:1]):
                if (b, a) in out:
                    out.remove((b, a))
                else:
                    out.add((a, b))
    return out


def step(a: tuple[int, int], b: tuple[int, int]) -> tuple[int, int]:
    return (b[0] - a[0], b[1] - a[1])


def turn(d1: tuple[int, int], d2: tuple[int, int]) -> int:
    """Positive when going from direction `d1` to `d2` turns left."""
    return d1[0] * d2[1] - d1[1] * d2[0]


def contours(rows: list[str]) -> list[list[tuple[int, int]]]:
    """The outline of the pixels: closed paths, anticlockwise, without a point mid-line. Where two
    pixels meet only at a corner, each path turns left there and keeps to its own pixels."""
    left = edges(rows)
    paths: list[list[tuple[int, int]]] = []
    while left:
        start = min(left)
        left.remove(start)
        path = [start[0], start[1]]
        while path[-1] != path[0]:
            here, came = path[-1], step(path[-2], path[-1])
            e = max((e for e in left if e[0] == here), key=lambda e: turn(came, step(here, e[1])))
            left.remove(e)
            path.append(e[1])
        path.pop()
        paths.append([p for i, p in enumerate(path) if turn(step(path[i - 1], p), step(p, path[(i + 1) % len(path)]))])
    return paths


def charstring(rows: list[str], width: int):
    pen = T2CharStringPen(width, None)
    for path in contours(rows):
        pen.moveTo(path[0])
        for p in path[1:]:
            pen.lineTo(p)
        pen.closePath()
    return pen.getCharString()


def build() -> TTFont:
    bold = TTFont(BOLD)
    advance = bold["hmtx"]["m"][0]
    assert len(max(M, key=len)) * PIXEL < advance, "the m would touch the letter after it"
    hhea, os2, post = bold["hhea"], bold["OS/2"], bold["post"]
    private = bold["CFF "].cff.topDictIndex[0].Private
    fb = FontBuilder(bold["head"].unitsPerEm, isTTF=False)
    fb.setupGlyphOrder([".notdef", "m"])
    fb.setupCharacterMap({ord("m"): "m"})
    fb.setupCFF(
        "LeafBoldM-Bold",
        {"FullName": "Leaf Bold M", "FamilyName": "Leaf Bold M", "Weight": "Bold"},
        {".notdef": charstring([], advance), "m": charstring(M, advance)},
        {k: getattr(private, k) for k in ("BlueValues", "OtherBlues", "BlueScale", "BlueShift", "BlueFuzz", "StdHW", "StdVW")},
    )
    fb.setupHorizontalMetrics({".notdef": (advance, 0), "m": (advance, 0)})
    fb.setupHorizontalHeader(ascent=hhea.ascent, descent=hhea.descent, lineGap=hhea.lineGap)
    fb.setupNameTable(
        {
            "copyright": "Drawn for Leaf (github.com/notes-supply/leaf), AGPL-3.0-only",
            "familyName": "Leaf Bold M",
            "styleName": "Bold",
            "uniqueFontIdentifier": "Leaf Bold M 1.000",
            "fullName": "Leaf Bold M",
            "psName": "LeafBoldM-Bold",
            "version": "Version 1.000",
        }
    )
    fb.setupOS2(
        version=os2.version,
        usWeightClass=os2.usWeightClass,
        fsSelection=os2.fsSelection,
        fsType=0,
        achVendID="NONE",
        sTypoAscender=os2.sTypoAscender,
        sTypoDescender=os2.sTypoDescender,
        sTypoLineGap=os2.sTypoLineGap,
        usWinAscent=os2.usWinAscent,
        usWinDescent=os2.usWinDescent,
        sxHeight=os2.sxHeight,
        sCapHeight=os2.sCapHeight,
        usDefaultChar=0,
        usBreakChar=ord("m"),
        usMaxContext=0,
    )
    fb.setupPost(underlinePosition=post.underlinePosition, underlineThickness=post.underlineThickness)
    head = fb.font["head"]
    head.created = head.modified = DRAWN
    head.macStyle = bold["head"].macStyle
    head.lowestRecPPEM = bold["head"].lowestRecPPEM
    fb.font.flavor = "woff2"
    return fb.font


def check(path: Path) -> None:
    """Stops unless the font at `path` is the m alone, as wide and as tall as Minecraft Bold's."""
    bold, m = TTFont(BOLD), TTFont(path)
    assert m.getBestCmap() == {ord("m"): "m"}, m.getBestCmap()
    assert m.getGlyphOrder() == [".notdef", "m"], m.getGlyphOrder()
    assert m["hmtx"]["m"] == bold["hmtx"]["m"], (m["hmtx"]["m"], bold["hmtx"]["m"])
    assert m["head"].unitsPerEm == bold["head"].unitsPerEm
    for table, fields in {
        "hhea": ("ascent", "descent", "lineGap"),
        "OS/2": ("usWeightClass", "fsSelection", "sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent", "sxHeight", "sCapHeight"),
    }.items():
        for field in fields:
            assert getattr(m[table], field) == getattr(bold[table], field), (table, field)
    # The ink of each: on the baseline, the x-height tall, from the left edge to a pixel short of the advance.
    ink = []
    for font in (bold, m):
        pen = BoundsPen(font.getGlyphSet())
        font.getGlyphSet()["m"].draw(pen)
        ink.append(pen.bounds)
    assert ink[0] == ink[1], ink


if __name__ == "__main__":
    build().save(OUT)
    check(OUT)
    print(f"Wrote {OUT.relative_to(Path.cwd()) if OUT.is_relative_to(Path.cwd()) else OUT}: one m, {OUT.stat().st_size} bytes.")
