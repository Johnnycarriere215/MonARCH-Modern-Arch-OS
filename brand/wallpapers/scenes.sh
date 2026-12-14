#!/usr/bin/env bash
# Render the scenic wallpapers (moon, aurora, dust, dunes, minimal) for a
# theme, coloured from its own colors.toml, into themes/<id>/backgrounds.
#   brand/wallpapers/scenes.sh <theme-id> [scene...]     (3840x2160 JPG)
set -euo pipefail
cd "$(dirname "$0")/../.."
id=${1:?theme id}; shift
scenes=("${@:-moon aurora dust dunes minimal}"); read -ra scenes <<<"${scenes[*]}"
toml=themes/$id/colors.toml; [[ -f "$toml" ]] || { echo "no theme: $id" >&2; exit 1; }
get() { awk -F'"' -v k="$1" '$0 ~ "^"k"[ ]*=" { print $2; exit }' "$toml"; }
bg=$(get bg) bg2=$(get bg_alt) acc=$(get accent) acc2=$(get accent_alt) fg=$(get fg)
out=themes/$id/backgrounds; mkdir -p "$out"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
seed=$(( $(printf '%s' "$id" | cksum | cut -d' ' -f1) % 1000 ))
for sc in "${scenes[@]}"; do
  python3 brand/wallpapers/scenes.py "$sc" "$t/$sc.svg" --bg "$bg" --bg2 "$bg2" \
    --accent "$acc" --accent2 "$acc2" --fg "$fg" --seed "$seed"
  rsvg-convert -w 3840 -h 2160 "$t/$sc.svg" -o "$t/$sc.png"
  magick "$t/$sc.png" -quality 92 "$out/$id-$sc.jpg"
  echo "  $out/$id-$sc.jpg"
done
