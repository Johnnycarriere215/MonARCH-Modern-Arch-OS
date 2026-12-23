#!/usr/bin/env python3
"""Draws a 16x16 starter character (4-frame idle bob) into art/hero/.
Replace it: open art/hero_idle.png in Pixelorama (monarch-sprite open ...)."""
import sys
from pathlib import Path
from PIL import Image

out = Path(sys.argv[1] if len(sys.argv) > 1 else "art/hero")
out.mkdir(parents=True, exist_ok=True)
O, B, S, E = (24, 20, 37, 255), (82, 160, 220, 255), (240, 200, 160, 255), (24, 20, 37, 255)
body = ["....OOOO....",
        "...OSSSSO...",
        "...OSESEO...",
        "...OSSSSO...",
        "....OOOO....",
        "...OBBBBO...",
        "..OBBBBBBO..",
        "..OBBBBBBO..",
        "...OBBBBO...",
        "...OB..BO...",
        "...OO..OO..."]
colors = {"O": O, "B": B, "S": S, "E": E}
for n, dy in enumerate([0, 0, 1, 1]):
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(body):
        for x, c in enumerate(row):
            if c in colors:
                im.putpixel((x + 2, y + 4 + (dy if y < 9 else 0)), colors[c])
    im.save(out / f"idle_{n}.png")
print(out)
