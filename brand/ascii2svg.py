#!/usr/bin/env python3
"""Render block-character ASCII art as a vector SVG.

  ascii2svg.py <in.ascii> <out.svg> [--fill #hex] [--cell 10] [--gap 1.0]

Cells are 1 wide x 2 tall. █ ▀ ▄ ▌ ▐ fill (half) cells; the shades ▓ ▒ ░ become
full cells at 0.75 / 0.5 / 0.25 opacity. Runs of equal cells are merged so no
seams show. --gap widens letter gaps (columns empty in every row)."""
import argparse, pathlib
ap = argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("dst")
ap.add_argument("--fill", default="#ffffff"); ap.add_argument("--cell", type=float, default=10)
ap.add_argument("--gap", type=float, default=1.0)
a = ap.parse_args()
lines = [l.rstrip() for l in pathlib.Path(a.src).read_text().splitlines()]
while lines and not lines[-1].strip(): lines.pop()
while lines and not lines[0].strip(): lines.pop(0)
left = min(len(l) - len(l.lstrip()) for l in lines if l.strip())
lines = [l[left:] for l in lines]
cols = max(len(l) for l in lines)
S = a.cell
SHADE = {"▓": 0.75, "▒": 0.5, "░": 0.25}
def halves(c):  # (top, bottom) opacity
    if c == "█": return (1, 1)
    if c == "▀": return (1, 0)
    if c == "▄": return (0, 1)
    if c in SHADE: return (SHADE[c], SHADE[c])
    return (0, 0)
rows = []
for l in lines:
    l = l.ljust(cols); hs = [halves(c) for c in l]
    rows.append([h[0] for h in hs]); rows.append([h[1] for h in hs])
empty = [not any(r[x] for r in rows) for x in range(cols)]
xs = [0.0]
for x in range(cols): xs.append(xs[-1] + S * (a.gap if empty[x] else 1))
out = []
for y, row in enumerate(rows):
    x = 0
    while x < cols:
        v = row[x]
        if v:
            s = x
            while x < cols and row[x] == v: x += 1
            op = "" if v == 1 else f' fill-opacity="{v}"'
            out.append(f'<rect x="{xs[s]:g}" y="{y*S:g}" width="{xs[x]-xs[s]:g}" height="{S:g}"{op}/>')
        else:
            x += 1
w, h = xs[-1], len(rows) * S
pathlib.Path(a.dst).write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}" '
    f'shape-rendering="crispEdges"><g fill="{a.fill}">{"".join(out)}</g></svg>\n')
print(f"{a.dst}: {w:g}x{h:g}")
