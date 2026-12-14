#!/usr/bin/env bash
# Build "Windows-10-Big": the Windows-10 cursor theme in sizes 24 to 64 px.
# The original ships one 32 px image per cursor, so Hyprland and GTK/Qt apps
# can never draw it bigger than 32 physical px (Chromium-based apps scale it
# themselves, which is why only they looked right).
#   brand/cursor/build.sh [src-theme] [dest-dir]
# Undo: rm -rf ~/.local/share/icons/Windows-10-Big and set the theme back to
# Windows-10 in ~/.config/hypr/user.lua.
set -uo pipefail
src=${1:-/usr/share/icons/Windows-10}
dest=${2:-$HOME/.local/share/icons/Windows-10-Big}
sizes=(24 32 40 48 56 64)
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
rm -rf "$dest"; mkdir -p "$dest/cursors"
ok=0 kept=0
for cur in "$src"/cursors/*; do
  name=$(basename "$cur"); d="$work/$name"; mkdir -p "$d"
  if ! xcur2png -q -c "$d/conf" -d "$d" "$cur" >/dev/null 2>&1; then
    cp -P "$cur" "$dest/cursors/"; kept=$((kept + 1)); continue
  fi
  : > "$d/out.conf"
  while read -r size xh yh png delay; do
    [[ "$size" =~ ^[0-9]+$ ]] || continue
    for s in "${sizes[@]}"; do
      o="$d/$s-$(basename "$png")"
      # scale the whole image by s/size: images can be larger than nominal
      pct=$(awk -v a="$s" -v b="$size" 'BEGIN { printf "%.4f", 100 * a / b }')
      magick "$png" -filter Mitchell -resize "${pct}%" "$o" || continue
      echo "$s $(( (xh * s + size / 2) / size )) $(( (yh * s + size / 2) / size )) $o ${delay:-}" >> "$d/out.conf"
    done
  done < "$d/conf"
  if xcursorgen "$d/out.conf" "$dest/cursors/$name" 2>/dev/null; then ok=$((ok + 1))
  else cp -P "$cur" "$dest/cursors/"; kept=$((kept + 1)); fi
done
printf '[Icon Theme]\nName=Windows-10-Big\nComment=Windows 10 cursors in sizes 24-64 (built by MonARCH)\nInherits=Windows-10\n' > "$dest/index.theme"
echo "built $dest: $ok cursors scaled, $kept kept as-is, sizes ${sizes[*]}"
