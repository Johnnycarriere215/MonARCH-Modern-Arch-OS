#!/usr/bin/env python3
"""bar-logo.ascii -> bar-logo.svg: each block character becomes vector
rectangles (a cell is 1 wide, 2 tall; ▀/▄ fill one half). Horizontal runs are
merged so there are no hairline seams. Pure white: the bar tints it to the
theme colour, so it follows every theme."""
import pathlib, sys
here = pathlib.Path(__file__).parent
lines = [l.rstrip() for l in (here / "bar-logo.ascii").read_text().splitlines()]
lines = [l for l in lines if l.strip()]
left = min(len(l) - len(l.lstrip()) for l in lines)
lines = [l[left:] for l in lines]
cols = max(len(l) for l in lines)
S = 10                      # px per cell width; a cell is S wide, 2S tall
half = []                   # rows of half-cells
for l in lines:
    top = [c in "█▀" for c in l.ljust(cols)]
    bot = [c in "█▄" for c in l.ljust(cols)]
    half += [top, bot]
# Columns that are empty in every row are the gaps between letters. They are
# one cell wide in the ASCII, which disappears at bar size (20 px tall), so
# widen them: the letters stay identical, they just stop touching.
GAP = 2.4
empty = [not any(r[x] for r in half) for x in range(cols)]
xs = [0.0]
for x in range(cols): xs.append(xs[-1] + S * (GAP if empty[x] else 1))
rects = []
for y, row in enumerate(half):
    x = 0
    while x < cols:
        if row[x]:
            s = x
            while x < cols and row[x]: x += 1
            rects.append(f'<rect x="{xs[s]:g}" y="{y*S}" width="{xs[x]-xs[s]:g}" height="{S}"/>')
        else:
            x += 1
w, h = round(xs[-1]), len(half) * S
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
       f'shape-rendering="crispEdges"><g fill="#ffffff">{"".join(rects)}</g></svg>\n')
(here / "bar-logo.svg").write_text(svg)
print(f"{w}x{h} aspect {w/h:.4f}")
