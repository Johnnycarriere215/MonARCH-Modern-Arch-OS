#!/usr/bin/env bash
# Round 4 (2026-12-13): pixel-exact Delta Corps "MONARCH" bar logo, clock
# centred on the bar, Windows-size cursor (32), Nautilus + kitty as defaults
# (Dolphin, Alacritty, Chromium dropped from base), MonARCH Snip on
# Super+Shift+S, satty themed, quick toggles (night light, keep awake,
# recording, colour picker), notification dismiss keys.
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
for b in monarch-snip monarch-toggle; do ln -sf "$MONARCH_HOME/bin/$b" "$HOME/.local/bin/$b"; done
command -v satty >/dev/null || monarch pkg add satty || true
xdg-mime default org.gnome.Nautilus.desktop inode/directory application/x-gnome-saved-search || true
u="$HOME/.config/hypr/user.lua"
[[ -f "$u" ]] && sed -i 's/"XCURSOR_SIZE", "24"/"XCURSOR_SIZE", "32"/; s/setcursor Windows-10 24/setcursor Windows-10 32/; s/cursor-size 24/cursor-size 32/' "$u"
"$MONARCH_HOME/bin/monarch-config-apply" || true
monarch keys apply || true
monarch-rise-brand || true
