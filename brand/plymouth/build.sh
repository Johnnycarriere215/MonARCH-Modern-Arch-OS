#!/usr/bin/env bash
# Render the MonARCH Plymouth theme (the bloody logo, bleeding).
#   brand/plymouth/build.sh [out-dir]       needs python3, rsvg-convert, magick
# Frames and drop positions come from bloody.py; this turns them into PNGs,
# blurs the glow, and fills @GEOMETRY@ / @BLEED@ / @FRAMES@ into monarch.script.
# crown.png / crown-glow.png / tagline.png are not used by the splash any
# more; the MonARCH wallpapers and Snip still take them from here.
set -euo pipefail
cd "$(dirname "$0")"
out=${1:-./theme}; mkdir -p "$out"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT

python3 bloody.py "$t" >/dev/null
for f in "$t"/*.svg; do rsvg-convert "$f" -o "$out/$(basename "${f%.svg}").png"; done
magick "$out/glow.png" -bordercolor none -border 140 -blur 0x46 \
  -channel A -evaluate multiply 1.5 +channel "$out/glow.png"

svg() { printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s" width="%s" height="%s">%s</svg>' "$@"; }
svg "0 0 4 2" 4 2 '<rect width="4" height="2" fill="#c8323f"/>' | rsvg-convert -o "$out/bar.png"
svg "0 0 4 2" 4 2 '<rect width="4" height="2" fill="#3a2a30"/>' | rsvg-convert -o "$out/track.png"
svg "0 0 12 12" 12 12 '<circle cx="6" cy="6" r="5" fill="#e5484d"/>' | rsvg-convert -o "$out/bullet.png"
svg "0 0 420 44" 420 44 '<rect x="1" y="1" width="418" height="42" rx="21" fill="#1d1820" stroke="#7a1420" stroke-width="2"/>' | rsvg-convert -o "$out/entry.png"
crown='<path d="M 56 176 L 68 96 L 104 132 L 128 84 L 152 132 L 188 96 L 200 176 Z"/><rect x="54" y="184" width="148" height="16" rx="6"/><circle cx="68" cy="96" r="9"/><circle cx="128" cy="84" r="11"/><circle cx="188" cy="96" r="9"/>'
svg "40 70 176 140" 264 210 "<g fill=\"#DCA561\">$crown</g>" | rsvg-convert -o "$out/crown.png"
svg "40 70 176 140" 264 210 "<g fill=\"#FFA066\">$crown</g>" | rsvg-convert -o "$t/glow-src.png"
magick "$t/glow-src.png" -bordercolor none -border 80 -blur 0x26 -channel A -evaluate multiply 1.6 +channel "$out/crown-glow.png"
svg "0 0 360 30" 360 30 '<text x="180" y="21" text-anchor="middle" font-family="JetBrainsMono NF" font-size="17" letter-spacing="4" fill="#727169">ARCH LINUX, MADE YOURS</text>' | rsvg-convert -o "$out/tagline.png"

geometry=$(sed 's/^\([A-Z_]*\)=\(.*\)$/\1 = \2;/' "$t/geometry.txt")
python3 - "$out/monarch.script" "$geometry" "$t/bleed.script" "$out" <<'PY'
import sys, pathlib
dst, geometry, bleed, out = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3]).read_text(), pathlib.Path(sys.argv[4])
frames = "\n".join(f'drip_i[{i}] = Image("{p.name}");' for i, p in enumerate(sorted(out.glob("drip-*.png"))))
src = pathlib.Path("monarch.script").read_text()
for ph in ("@GEOMETRY@", "@BLEED@", "@FRAMES@"):
    lines = [l for l in src.splitlines() if ph in l]
    if lines != [ph]:
        sys.exit(f"monarch.script: {ph} must appear exactly once, alone on its line")
pathlib.Path(dst).write_text(src.replace("@GEOMETRY@", geometry).replace("@BLEED@", bleed).replace("@FRAMES@", frames))
PY
cp monarch.plymouth "$out/"
cp "$t/bleed.json" "$out/"                # for the login/lock screens and screensaver
cp "$out/drip-$(printf %02d $(( $(ls "$out"/drip-*.png | wc -l) - 1 )))".png "$out/drip.png"   # lettering blood, fully run
echo "theme rendered to $out ($(ls "$out" | wc -l) files, $(du -sh "$out" | cut -f1))"
