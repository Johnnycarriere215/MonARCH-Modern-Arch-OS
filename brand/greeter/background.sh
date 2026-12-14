#!/usr/bin/env bash
# Render the login screen backdrop: slow crimson smoke on obsidian (1920x1080).
#   brand/greeter/background.sh out.jpg
set -euo pipefail
out=${1:?out.jpg}
magick -seed 1797 -size 480x270 plasma:fractal -colorspace gray -blur 0x9 -auto-level \
  -sigmoidal-contrast 7x50% -resize 1920x1080\! \
  \( -size 1920x1080 radial-gradient:'#ffffff'-'#000000' -evaluate multiply 1.4 \) -compose multiply -composite \
  +level-colors '#08070a','#8a1a28' \
  \( -size 1920x1080 xc:none -fill 'rgba(200,50,63,0.10)' -draw 'circle 960,330 960,-200' -blur 0x120 \) -compose screen -composite \
  -quality 90 "$out"
