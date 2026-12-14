#!/usr/bin/env python3
"""Frames for the MonARCH boot splash: the bloody logo, bleeding.

    bloody.py <out-dir> [--cell 13]

Writes SVGs (build.sh turns them into PNGs):
  body.svg            the letters (top five text rows of brand/monarch.ascii)
  glow.svg            a soft crimson halo behind them (blurred by build.sh)
  drip-NN.svg         blood running down from the letters, frame by frame
  stream/drop/bead.svg + bleed.script       the live pixel blood
  geometry.txt        sizes the Plymouth script needs (sourced by build.sh)

Everything sits on the same grid as the logo: one text column = 1 cell wide,
one text row = 2 cells tall, so the blood is made of the same pixels.
"""
import argparse, math, pathlib, random

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--cell", type=float, default=13)
ap.add_argument("--src", default=str(pathlib.Path(__file__).resolve().parent.parent / "monarch.ascii"))
a = ap.parse_args()
out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
S = a.cell
REVEAL, LOOP, BODY_ROWS = 30, 140, 10          # frames, frames, half-rows of letters
RED, DEEP, BRIGHT = "#c8323f", "#7a1420", "#e5484d"

lines = [l.rstrip() for l in pathlib.Path(a.src).read_text().splitlines()]
while lines and not lines[-1].strip(): lines.pop()
left = min(len(l) - len(l.lstrip()) for l in lines if l.strip())
lines = [l[left:] for l in lines]
cols = max(len(l) for l in lines)
SHADE = {"▓": .75, "▒": .5, "░": .25}
BODY_SHADE = {.75: .95, .5: .78, .25: .5}      # letters read clean, not mushy
def halves(c):
    if c == "█": return (1, 1)
    if c == "▀": return (1, 0)
    if c == "▄": return (0, 1)
    if c in SHADE: return (SHADE[c], SHADE[c])
    return (0, 0)
grid = []
for l in lines:
    hs = [halves(c) for c in l.ljust(cols)]
    grid.append([h[0] for h in hs]); grid.append([h[1] for h in hs])
rows = len(grid)
W = cols * S
BODY_H = BODY_ROWS * S
DRIP_ROWS = rows - BODY_ROWS
FALL = 300                                     # px below the drips that drops travel
DROP_H = DRIP_ROWS * S + FALL


def svg(w, h, body, defs=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:g}" height="{h:g}" viewBox="0 0 {w:g} {h:g}">'
            f'<defs>{defs}</defs>{body}</svg>')


def runs(row_vals, y, colour_for):
    """Merge equal neighbouring cells into one rect (no seams)."""
    o, x = [], 0
    while x < cols:
        v = row_vals[x]
        if v:
            s = x
            while x < cols and row_vals[x] == v: x += 1
            o.append(f'<rect x="{s*S:g}" y="{y:g}" width="{(x-s)*S:g}" height="{S:g}" fill="{colour_for(y)}" fill-opacity="{v:g}"/>')
        else:
            x += 1
    return "".join(o)


# --- body: letters with a top-to-bottom crimson gradient --------------------
def body_colour(y):
    t = y / max(1, BODY_H - S)
    a_, b_ = [int(BRIGHT[i:i+2], 16) for i in (1, 3, 5)], [int(RED[i:i+2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(p + (q - p) * t):02x}" for p, q in zip(a_, b_))
firm = [[BODY_SHADE.get(v, v) for v in grid[y]] for y in range(BODY_ROWS)]
body = "".join(runs(firm[y], y * S, body_colour) for y in range(BODY_ROWS))
(out / "body.svg").write_text(svg(W, BODY_H, body))
(out / "glow.svg").write_text(svg(W, BODY_H, "".join(runs(grid[y], y * S, lambda _y: RED) for y in range(BODY_ROWS))))

# --- drips: each column bleeds to its own depth at its own pace -------------
rng = random.Random(1797)
depth, start, speed = [], [], []
for x in range(cols):
    d = 0
    while d < DRIP_ROWS and grid[BODY_ROWS + d][x]: d += 1
    depth.append(d)
    start.append(rng.uniform(0, 14))
    speed.append(rng.uniform(.45, 1.0))
EXTRA = [0] * cols        # fresh blood is live now (bleed.json / bleed.script)
TOTAL = [depth[x] + EXTRA[x] for x in range(cols)]
DRIP_ROWS = max(TOTAL) + 2
DROP_H = DRIP_ROWS * S + FALL


def cell(x, d):
    """Opacity of drip cell d in column x: the art, then fresh blood that thins."""
    if d < depth[x]: return grid[BODY_ROWS + d][x]
    if d < TOTAL[x]: return round(.95 - .3 * (d - depth[x]) / max(1, EXTRA[x]), 2)
    return 0


def ease(t):  # fast start, slow settle: liquid running out of energy
    t = max(0.0, min(1.0, t)); return 1 - (1 - t) ** 2.2


def drip_colour(y):
    t = y / max(1, DRIP_ROWS * S)
    a_, b_ = [int(RED[i:i+2], 16) for i in (1, 3, 5)], [int(DEEP[i:i+2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(p + (q - p) * t):02x}" for p, q in zip(a_, b_))


for f in range(REVEAL):
    parts = []
    for x in range(cols):
        if not TOTAL[x]: continue
        p = ease((f - start[x]) / (REVEAL - 14) / speed[x] * .55)
        shown = p * TOTAL[x]
        full = int(shown)
        for d in range(full):
            v = cell(x, d)
            parts.append(f'<rect x="{x*S:g}" y="{d*S:g}" width="{S:g}" height="{S:g}" fill="{drip_colour(d*S)}" fill-opacity="{v:g}"/>')
        frac = shown - full
        if full < TOTAL[x] and frac > 0.05:      # the running head: a partial cell
            v = cell(x, full)
            parts.append(f'<rect x="{x*S:g}" y="{full*S:g}" width="{S:g}" height="{S*frac:.2f}" fill="{drip_colour(full*S)}" fill-opacity="{v:g}"/>')
        if EXTRA[x] and shown > depth[x]:        # liquid bead on the tip of fresh blood
            parts.append(f'<ellipse cx="{x*S + S/2:g}" cy="{shown*S:.1f}" rx="{S*.62:.1f}" ry="{S*.72:.1f}" fill="{DEEP}"/>')
    (out / f"drip-{f:02d}.svg").write_text(svg(W, DRIP_ROWS * S, "".join(parts)))

# --- live blood: streams that run, drip, splat, dry and start again ---------
# Every consumer (Plymouth script, login, lock, screensaver) runs the same
# model from bleed.json / bleed.script, so it all bleeds the same way:
#   s = (t - start) mod cycle            (hidden while t < start)
#   0..run          the stream runs down to its length, head first
#   run..cycle-dry  a bead swells on the tip every `drip` s and falls to the floor
#   last `dry` s    the stream fades out (dries), then it runs again
cand = []
for x in range(cols):
    d = depth[x]
    if d and grid[BODY_ROWS + d - 1][x] >= .25: cand.append((x, d))
    elif not d and grid[BODY_ROWS - 1][x] >= .25: cand.append((x, 0))
rng.shuffle(cand)
cand.sort(key=lambda c: -c[1] - rng.random() * 4)      # deep art drips first, a bit mixed
live = []
for x, d in cand:
    if all(abs(x - c["col"]) >= 2 for c in live):
        long_ = d >= 3 and rng.random() < .6
        # pixel blood: the stream is the letter's own column, running out of it
        live.append({"col": x, "x": x * S + S / 2, "top": 0,
                     "len": round(d * S + S * (rng.uniform(7, 13) if long_ else rng.uniform(3, 7)), 1),
                     "cycle": round(rng.uniform(11, 22), 2), "run": round(rng.uniform(2.2, 5.5), 2),
                     "drip": round(rng.uniform(0.9, 1.8), 2), "start": round(rng.uniform(0, 3.5), 2)})
    if len(live) == 18: break
live.sort(key=lambda c: c["x"])
FLOOR = round(max(c["top"] + c["len"] for c in live) + S * 7)   # drops fade out by here
SW, R0 = float(S), round(S * .55, 1)                   # stream = one cell wide; bead half-size
G = 1500.0                                              # px/s^2 at this cell size
r = R0
# A stream: wide where it leaves the letter, thinning to the tip, with a wet
# highlight. Plymouth and the QML screens both just stretch it to length.
(out / "stream.svg").write_text(svg(SW, 256, '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
    f'<stop offset="0" stop-color="{RED}"/><stop offset=".75" stop-color="#b52a38"/><stop offset="1" stop-color="#9a1e2c"/></linearGradient></defs>'
    f'<rect width="{SW:g}" height="256" fill="url(#g)"/>'
    f'<rect width="{SW*.22:g}" height="256" fill="{BRIGHT}" fill-opacity=".35"/>'
    f'<rect x="{SW*.78:g}" width="{SW*.22:g}" height="256" fill="{DEEP}" fill-opacity=".45"/>'))
(out / "drop.svg").write_text(svg(r * 2, r * 3, f'<rect width="{r*2:g}" height="{r*3:g}" fill="{RED}"/><rect width="{r*.44:g}" height="{r*3:g}" fill="{BRIGHT}" fill-opacity=".4"/>'))
(out / "bead.svg").write_text(svg(r * 2, r * 2, f'<rect width="{r*2:g}" height="{r*2:g}" fill="#9a1e2c"/><rect width="{r*.44:g}" height="{r*2:g}" fill="{BRIGHT}" fill-opacity=".3"/>'))
# Tide waves for the "bleed" screensaver: seamless 600 px tiles the GPU scrolls.
def wave_tile(name, amp, top, c1, c2, crest):
    pts = []
    for i in range(0, 601, 6):
        y = top + amp * math.sin(2 * math.pi * i / 600) + amp * .45 * math.sin(2 * math.pi * 2 * i / 600 + 1.3) \
            + amp * .2 * math.sin(2 * math.pi * 5 * i / 600 + .4)
        pts.append(f"{i},{y:.1f}")
    path = "M0,180 L" + " L".join(pts) + " L600,180 Z"
    line = "M" + " L".join(pts)
    (out / name).write_text(svg(600, 180, f'<defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient></defs>'
        f'<path d="{path}" fill="url(#w)"/><path d="{line}" stroke="{crest}" stroke-width="1.6" fill="none" stroke-opacity=".6"/>'))
wave_tile("wave-back.svg", 9, 22, "#8a1a28", "#3c0810", "#c8323f")
wave_tile("wave-front.svg", 7, 34, "#7a1420", "#1e040a", BRIGHT)
import json
DRIP_H = DRIP_ROWS * S
bleed = {"w": W, "body_h": BODY_H, "drip_h": DRIP_H, "floor": FLOOR, "cell": S,
         "stream_w": SW, "bead_r": R0, "gravity": G, "dry": 1.2, "streams": live}
(out / "bleed.json").write_text(json.dumps(bleed, indent=1))
L = [f"NS = {len(live)}; FLOOR = {FLOOR}; SW = {SW}; R0 = {R0}; GRAV = {G}; DRY = 1.2;"]
for k, c in enumerate(live):
    L.append(f'sx[{k}] = {c["x"]:g}; stop[{k}] = {c["top"]:g}; slen[{k}] = {c["len"]:g}; scyc[{k}] = {c["cycle"]:g}; '
             f'srun[{k}] = {c["run"]:g}; sdrip[{k}] = {c["drip"]:g}; sstart[{k}] = {c["start"]:g};')
(out / "bleed.script").write_text("\n".join(L) + "\n")

(out / "geometry.txt").write_text(
    f"LOGO_W={W:g}\nBODY_H={BODY_H:g}\nDRIP_H={DRIP_H:g}\nFLOOR_Y={FLOOR}\nREVEAL={REVEAL}\n")
print(f"{out}: logo {W:g}x{BODY_H:g}, art drips {DRIP_ROWS} rows, {REVEAL} reveal frames, {len(live)} live streams, floor {FLOOR}px")
