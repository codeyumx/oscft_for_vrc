"""Draws the app icon (two eyes, a mouth and a face line on the teal-to-indigo tile) into
apps/facebridge/src-tauri/icons/ and apps/facebridge/ui/logo.png.

Usage: python scripts/make-icon.py   (needs Pillow)
"""

import io
import math
import struct
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "apps/facebridge/src-tauri/icons"

TEAL = (20, 184, 166, 255)
INDIGO = (74, 61, 214, 255)
WHITE = (245, 248, 252, 255)
PUPIL = (18, 24, 38, 255)
IRIS = (60, 224, 200, 255)


def draw(size: int) -> Image.Image:
    """One icon size, drawn on a 512 grid. Below 64 px the lines are heavier and the face line shorter."""
    ss = 8 if size < 256 else 4
    n = size * ss
    k = n / 512
    bold = 1.0 if size >= 64 else 1.45 if size >= 32 else 1.8

    # Tile: diagonal gradient (x + y), rounded corners.
    ramp = Image.linear_gradient("L")
    ramp = Image.blend(ramp, ramp.transpose(Image.Transpose.TRANSPOSE), 0.5).resize((n, n))
    tile = Image.composite(Image.new("RGBA", (n, n), INDIGO), Image.new("RGBA", (n, n), TEAL), ramp)
    mask = Image.new("L", (n, n), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, n - 1, n - 1), radius=113 * k, fill=255)
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    img.paste(tile, (0, 0), mask)
    d = ImageDraw.Draw(img)

    def arc(box, span, width):
        """Elliptic arc (degrees, clockwise from 3 o'clock) with round caps."""
        w = width * k * bold
        x0, y0, x1, y1 = (v * k for v in box)
        d.arc((x0, y0, x1, y1), span[0], span[1], fill=WHITE, width=round(w))
        cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 - w / 2, (y1 - y0) / 2 - w / 2
        for a in span:
            px, py = cx + rx * math.cos(math.radians(a)), cy + ry * math.sin(math.radians(a))
            d.ellipse((px - w / 2, py - w / 2, px + w / 2, py + w / 2), fill=WHITE)

    def dot(cx, cy, r, fill):
        d.ellipse(((cx - r) * k, (cy - r) * k, (cx + r) * k, (cy + r) * k), fill=fill)

    # Face line: cheeks and jaw, open at the top (only the jaw when small, so it stays clear of the eyes).
    arc((76, 50, 436, 462), (-20, 200) if size >= 64 else (10, 170), 20)

    # Eyes: pointed almonds with a dark pupil and a teal iris.
    ew, eh, cy = 124, 74 * bold, 222
    for cx in (186, 326):
        upper = [(cx + ew / 2 * u, cy - eh / 2 * (1 - u * u)) for u in (i / 40 - 1 for i in range(81))]
        lower = [(x, 2 * cy - y) for x, y in reversed(upper)]
        d.polygon([(x * k, y * k) for x, y in upper + lower], fill=WHITE)
        dot(cx, cy, 23 * min(bold, 1.3), PUPIL)
        if size >= 32:
            dot(cx, cy, 10 * min(bold, 1.3), IRIS)

    # Mouth: a smile.
    arc((186, 262, 326, 364), (28, 152), 22)

    return img.resize((size, size), Image.LANCZOS)


def png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def ico(sizes) -> bytes:
    """ICO with one PNG entry per size, each drawn for its size."""
    blobs = [png(draw(s)) for s in sizes]
    out = struct.pack("<HHH", 0, 1, len(sizes))
    offset = 6 + 16 * len(sizes)
    for s, b in zip(sizes, blobs):
        out += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(b), offset)
        offset += len(b)
    return out + b"".join(blobs)


def main():
    for name, size in (("32x32.png", 32), ("128x128.png", 128), ("128x128@2x.png", 256), ("icon.png", 512)):
        (ICONS / name).write_bytes(png(draw(size)))
    (ICONS / "icon.ico").write_bytes(ico((16, 24, 32, 48, 64, 128, 256)))
    (ROOT / "apps/facebridge/ui/logo.png").write_bytes(png(draw(128)))


if __name__ == "__main__":
    main()
