#!/usr/bin/env python3
"""Scenic wallpapers as SVG, coloured from a palette, deterministic.

    scenes.py <scene> <out.svg> --bg A --bg2 B --accent C --accent2 D [--seed N]

Scenes: moon (moon over layered ridges), aurora (ribbons over stars),
dust (bokeh drift), dunes (soft layered waves), minimal (diagonal light).
Rendered by rsvg-convert at 3840x2160; used by brand/wallpapers/*.sh.
"""
import argparse, math, random

W, H = 3840, 2160


def mix(a, b, t):
    a = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(a, b))


def ridge(rng, base, amp, rough, n=96):
    """Mountain ridge path: midpoint-ish noise, closed to the bottom."""
    pts, y = [], base
    octs = [(rng.uniform(0, 6.28), f, amp / (i + 1) ** 1.3) for i, f in enumerate([1.3, 2.9, 6.1, 13.0, 27.0])]
    for i in range(n + 1):
        x = W * i / n
        u = i / n
        y = base - sum(a * (0.5 + 0.5 * math.sin(p + f * u * 6.28)) for p, f, a in octs) * rough
        pts.append(f"{x:.1f},{y:.1f}")
    return "M0," + str(H) + " L" + " L".join(pts) + f" L{W},{H} Z"


def head(defs=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
            f'<defs>{defs}</defs>')


def moon(o, rng):
    d = f'''<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{o.bg}"/><stop offset=".62" stop-color="{mix(o.bg, o.accent, .22)}"/>
      <stop offset="1" stop-color="{mix(o.bg, o.accent, .38)}"/></linearGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="{o.accent}" stop-opacity=".55"/>
      <stop offset=".35" stop-color="{o.accent}" stop-opacity=".16"/><stop offset="1" stop-color="{o.accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="disc" cx=".42" cy=".38"><stop offset="0" stop-color="{mix(o.accent, o.accent2, .45)}"/>
      <stop offset=".75" stop-color="{o.accent}"/><stop offset="1" stop-color="{mix(o.accent, o.bg, .25)}"/></radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="2.2"/></filter>'''
    s = [head(d), f'<rect width="{W}" height="{H}" fill="url(#sky)"/>']
    for _ in range(260):
        x, y, r = rng.uniform(0, W), rng.uniform(0, H * .55), rng.uniform(1, 3.2)
        s.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="{o.accent2}" opacity="{rng.uniform(.15, .6):.2f}"/>')
    cx, cy, R = W * .64, H * .33, 260
    s.append(f'<circle cx="{cx}" cy="{cy}" r="{R * 4.2}" fill="url(#halo)"/>')
    s.append(f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="url(#disc)"/>')
    s.append(f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="none" stroke="{o.accent2}" stroke-opacity=".45" stroke-width="5" filter="url(#soft)"/>')
    layers = 6
    for i in range(layers):
        t = i / (layers - 1)
        col = mix(mix(o.bg, o.accent, .30), o.bg2, t ** .7)
        base = H * (.70 + .055 * i)
        s.append(f'<path d="{ridge(rng, base, 330 - 35 * i, 1.0)}" fill="{col}"/>')
        if i < 3:   # thin mist between far ridges
            s.append(f'<rect y="{base - 40:.0f}" width="{W}" height="120" fill="{o.accent}" opacity=".05" filter="url(#soft)"/>')
    return "".join(s) + "</svg>"


def aurora(o, rng):
    d = f'''<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{o.bg2}"/>
      <stop offset="1" stop-color="{o.bg}"/></linearGradient>
    <filter id="b1" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="60"/></filter>
    <filter id="b2" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="22"/></filter>'''
    s = [head(d), f'<rect width="{W}" height="{H}" fill="url(#sky)"/>']
    for _ in range(420):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        s.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{rng.uniform(.8, 2.6):.1f}" fill="{o.fg}" opacity="{rng.uniform(.08, .45):.2f}"/>')
    for k, (col, op, blur) in enumerate([(o.accent, .40, "b1"), (o.accent2, .28, "b1"), (o.accent, .38, "b2"), (o.accent2, .30, "b2")]):
        ph, amp, y0 = rng.uniform(0, 6.28), rng.uniform(160, 300), H * rng.uniform(.30, .55)
        top, bot = [], []
        for i in range(0, 121):
            x = -200 + (W + 400) * i / 120
            u = i / 120
            y = y0 + amp * math.sin(ph + u * 5.2) + 90 * math.sin(ph * 2 + u * 13)
            thick = 60 + 140 * (0.5 + 0.5 * math.sin(ph + u * 9))
            top.append(f"{x:.0f},{y - thick:.0f}")
            bot.append(f"{x:.0f},{y + thick * .35:.0f}")
        s.append(f'<path d="M{" L".join(top)} L{" L".join(reversed(bot))} Z" fill="{col}" opacity="{op}" filter="url(#{blur})"/>')
    s.append(f'<path d="{ridge(rng, H * .93, 180, 1.0)}" fill="{o.bg}"/>')
    return "".join(s) + "</svg>"


def dust(o, rng):
    d = f'''<radialGradient id="bg" cx=".3" cy=".35" r=".9"><stop offset="0" stop-color="{mix(o.bg, o.accent, .16)}"/>
      <stop offset="1" stop-color="{o.bg2}"/></radialGradient>
    <filter id="f1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="26"/></filter>
    <filter id="f2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
    <filter id="f3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.5"/></filter>'''
    s = [head(d), f'<rect width="{W}" height="{H}" fill="url(#bg)"/>']
    for f, n, rr, op in (("f1", 34, (90, 220), (.10, .26)), ("f2", 70, (24, 70), (.15, .40)), ("f3", 220, (2, 9), (.25, .85))):
        for _ in range(n):
            # drift along a diagonal band
            t = rng.random()
            x = W * t + rng.gauss(0, 380)
            y = H * (.85 - .7 * t) + rng.gauss(0, 260)
            col = o.accent2 if rng.random() < .62 else o.accent
            s.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{rng.uniform(*rr):.0f}" fill="{col}" '
                     f'opacity="{rng.uniform(*op):.2f}" filter="url(#{f})"/>')
    return "".join(s) + "</svg>"


def dunes(o, rng):
    d = f'''<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{o.bg2}"/>
      <stop offset="1" stop-color="{mix(o.bg, o.accent, .18)}"/></linearGradient>'''
    s = [head(d), f'<rect width="{W}" height="{H}" fill="url(#sky)"/>']
    n = 9
    for i in range(n):
        t = i / (n - 1)
        y0 = H * (.30 + .08 * i)
        ph, amp = rng.uniform(0, 6.28), 110 - 6 * i
        pts = []
        for j in range(0, 97):
            u = j / 96
            x = W * u
            y = y0 + amp * math.sin(ph + u * 4.1) + amp * .45 * math.sin(ph * 1.7 + u * 9.3)
            pts.append(f"{x:.0f},{y:.0f}")
        col = mix(mix(o.accent, o.bg, .55), o.bg2, t ** .6)
        s.append(f'<path d="M0,{H} L{" L".join(pts)} L{W},{H} Z" fill="{col}"/>')
        s.append(f'<path d="M{" L".join(pts)}" fill="none" stroke="{o.accent2}" stroke-opacity="{.30 - .025 * i:.3f}" stroke-width="3"/>')
    return "".join(s) + "</svg>"


def minimal(o, rng):
    d = f'''<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{o.bg2}"/>
      <stop offset=".55" stop-color="{o.bg}"/><stop offset="1" stop-color="{mix(o.bg, o.accent, .30)}"/></linearGradient>
    <filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="140"/></filter>'''
    s = [head(d), f'<rect width="{W}" height="{H}" fill="url(#g)"/>',
         f'<ellipse cx="{W * .82}" cy="{H * .86}" rx="900" ry="420" fill="{o.accent}" opacity=".22" filter="url(#b)"/>',
         f'<line x1="{W * .08}" y1="{H * .92}" x2="{W * .36}" y2="{H * .92}" stroke="{o.accent2}" stroke-opacity=".55" stroke-width="3"/>']
    return "".join(s) + "</svg>"


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("scene", choices=["moon", "aurora", "dust", "dunes", "minimal"])
    ap.add_argument("out")
    for k in ("bg", "bg2", "accent", "accent2"):
        ap.add_argument("--" + k, required=True)
    ap.add_argument("--fg", default="#ffffff")
    ap.add_argument("--seed", type=int, default=7)
    o = ap.parse_args()
    svg = globals()[o.scene](o, random.Random(o.seed))
    open(o.out, "w").write(svg)
