#!/usr/bin/env bash
# Render the MonARCH theme's wallpapers (3840x2160) into themes/monarch/backgrounds.
# Needs python3, rsvg-convert, magick. Deterministic (fixed seeds).
set -euo pipefail
cd "$(dirname "$0")/../.."
out=themes/monarch/backgrounds; mkdir -p "$out"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
W=3840 H=2160 INK='#0e0c10' INK0='#08070a' RED='#c8323f' GOLD='#d9a54a'
python3 brand/ascii2svg.py brand/monarch.ascii "$t/bloody.svg" --fill "$RED" >/dev/null
python3 brand/ascii2svg.py brand/bar-logo.ascii "$t/delta.svg" --fill "$GOLD" --gap 2.4 >/dev/null
rsvg-convert -w 2600 "$t/bloody.svg" -o "$t/bloody.png"
rsvg-convert -w 2300 "$t/delta.svg" -o "$t/delta.png"
brand/plymouth/build.sh "$t/ply" >/dev/null
glow() { magick "$1" -bordercolor none -border 200 -blur 0x"$2" -channel A -evaluate multiply "$3" +channel "$4"; }

# 1. Bloody: the dripping wordmark with a crimson bloom.
glow "$t/bloody.png" 90 0.55 "$t/bloody-glow.png"
magick -size ${W}x$H radial-gradient:'#1a1216-'"$INK0" \
  "$t/bloody-glow.png" -gravity center -geometry +0-60 -composite \
  "$t/bloody.png" -gravity center -geometry +0-60 -composite -quality 92 "$out/01-bloody.jpg"

# 2. Delta Corps: gold wordmark, crown above, tagline below.
glow "$t/delta.png" 40 1.2 "$t/delta-glow.png"
magick -size ${W}x$H radial-gradient:'#17131a-'"$INK0" \
  "$t/delta-glow.png" -gravity center -geometry +0+40 -composite \
  "$t/delta.png" -gravity center -geometry +0+40 -composite \
  \( "$t/ply/crown.png" -resize 120% \) -gravity center -geometry +0-470 -composite \
  \( "$t/ply/tagline.png" -resize 260% \) -gravity center -geometry +0+420 -composite -quality 92 "$out/02-delta-corps.jpg"

# 3. Crown: a big glowing crown in a crimson halo.
magick -size ${W}x$H radial-gradient:'#3a0f16-'"$INK0" \
  \( "$t/ply/crown-glow.png" -resize 400% \) -gravity center -composite \
  \( "$t/ply/crown.png" -resize 400% \) -gravity center -composite -quality 92 "$out/03-crown.jpg"

# 4. Ember smoke: crimson fractal smoke, small Delta logo bottom right.
magick -seed 13 -size 960x540 plasma:fractal -blur 0x18 -colorspace gray -auto-level \
  -sigmoidal-contrast 9,62% +level-colors "$INK0,#7a1420" -gamma 0.8 -resize ${W}x$H! \
  \( "$t/delta.png" -resize 30% -channel A -evaluate multiply 0.55 +channel \) -gravity southeast -geometry +140+120 -composite \
  -quality 92 "$out/04-ember-smoke.jpg"

# 5. Gilded: near-black, a hairline of gold, the bloody mark small and quiet.
magick -size ${W}x$H gradient:"$INK-$INK0" \
  \( -size 1600x4 xc:"$GOLD" -channel A -evaluate set 70% +channel \) -gravity center -geometry +0+170 -composite \
  \( "$t/bloody.png" -resize 45% \) -gravity center -geometry +0-60 -composite -quality 92 "$out/05-gilded.jpg"
ls "$out"
