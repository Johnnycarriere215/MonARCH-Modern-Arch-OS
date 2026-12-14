#!/usr/bin/env bash
# Render the Limine boot-menu wallpaper (1920x1080): obsidian, the bloody
# MonARCH logo (bled out, as the splash ends) across the top, the middle left
# clear for the menu. Matches the Plymouth splash that follows it.
set -euo pipefail
cd "$(dirname "$0")"
out=${1:-./monarch-splash.png}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
../plymouth/build.sh "$tmp" >/dev/null
last=$(ls "$tmp"/drip-*.png | sort | tail -1)
magick "$tmp/body.png" "$last" -background none -append "$tmp/logo.png"
magick -size 1920x1080 gradient:'#0e0c10-#08070a' \
  \( "$tmp/glow.png" -resize 70% -channel A -evaluate multiply 0.45 +channel \) -gravity north -geometry +0-40 -composite \
  \( "$tmp/logo.png" -resize 70% \) -gravity north -geometry +0+70 -composite \
  -depth 8 PNG24:"$out"
echo "wallpaper: $out"
