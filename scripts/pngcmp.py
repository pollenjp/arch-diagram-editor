#!/usr/bin/env python3
"""Compare pixels in a rectangular region of two PNG images.

    pngcmp.py <a>.png <b>.png <x> <y> <w> <h>

Coordinates are in pixels with (0, 0) at top-left.
Exit codes: 0 if identical, 1 if different, 2 on error.
Prints 'same' or 'differ (...)' on line 1 and 'inked <non-white pixel count>' on line 2.
Standard library only (8-bit RGB/RGBA, non-interlaced).
"""

from __future__ import annotations

import struct
import sys
import zlib


def read_png(path: str, rows: int | None = None) -> tuple[int, int, int, bytes]:
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Not a PNG file: {path}")
    pos, idat, width = 8, b"", 0
    height = bpp = 0
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind = data[pos + 4 : pos + 8]
        body = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            width, height, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", body)
            if depth != 8 or color not in (2, 6) or interlace:
                raise ValueError(f"Only 8-bit non-interlaced RGB/RGBA PNGs are supported: {path}")
            bpp = 3 if color == 2 else 4
        elif kind == b"IDAT":
            idat += body
        elif kind == b"IEND":
            break
    raw = zlib.decompress(idat)
    stride = width * bpp
    out = bytearray(stride * height)
    prev = bytearray(stride)
    for y in range(height if rows is None else min(rows, height)):
        ftype = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)])
        for i in range(stride):
            a = line[i - bpp] if i >= bpp else 0
            b = prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            if ftype == 1:
                line[i] = (line[i] + a) & 0xFF
            elif ftype == 2:
                line[i] = (line[i] + b) & 0xFF
            elif ftype == 3:
                line[i] = (line[i] + (a + b) // 2) & 0xFF
            elif ftype == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if pa <= pb and pa <= pc else b if pb <= pc else c
                line[i] = (line[i] + pred) & 0xFF
        out[y * stride : (y + 1) * stride] = line
        prev = line
    return width, height, bpp, bytes(out)


def region(img: tuple[int, int, int, bytes], x: int, y: int, w: int, h: int) -> list[tuple[int, ...]]:
    width, height, bpp, px = img
    if x < 0 or y < 0 or x + w > width or y + h > height:
        raise ValueError(f"Region {x},{y},{w},{h} is outside image bounds ({width}x{height})")
    return [
        tuple(px[(yy * width + xx) * bpp : (yy * width + xx) * bpp + 3])
        for yy in range(y, y + h)
        for xx in range(x, x + w)
    ]


def main(argv: list[str]) -> int:
    if len(argv) != 7:
        print("Usage: pngcmp.py <a>.png <b>.png <x> <y> <w> <h>", file=sys.stderr)
        return 2
    try:
        x, y, w, h = (int(v) for v in argv[3:7])
        a, b = (region(read_png(p, y + h), x, y, w, h) for p in argv[1:3])
    except (OSError, ValueError, zlib.error) as e:
        print(e, file=sys.stderr)
        return 2
    inked = sum(1 for p in a if p != (255, 255, 255))
    same = a == b
    print("same" if same else f"differ ({sum(1 for p, q in zip(a, b) if p != q)} px)")
    print(f"inked {inked}")
    return 0 if same else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
