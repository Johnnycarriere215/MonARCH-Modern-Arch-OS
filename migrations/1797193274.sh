#!/usr/bin/env bash
# Round 5 (2026-12-13): Windows-size cursor that really is bigger everywhere
# (Windows-10-Big, sizes 24-64), fastfetch that fits tiled terminals, launcher
# without web search and with Delete -> "Are you sure?" -> uninstall, Super+K
# keybinding search, no error bells / event sounds, tray "running apps" stop
# button, volume + brightness widgets off the bar (OSD pop-ups remain).
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
for b in monarch-app monarch-running monarch-keys-show monarch-fetch; do ln -sf "$MONARCH_HOME/bin/$b" "$HOME/.local/bin/$b"; done
command -v xcursorgen >/dev/null || monarch pkg add xorg-xcursorgen || true
[[ -d "$HOME/.local/share/icons/Windows-10-Big" ]] || "$MONARCH_HOME/brand/cursor/build.sh" || true
for f in "$HOME/.config/gtk-3.0/settings.ini" "$HOME/.config/gtk-4.0/settings.ini"; do
  [[ -f "$f" ]] || continue
  sed -i 's/^gtk-cursor-theme-name=.*/gtk-cursor-theme-name=Windows-10-Big/; s/^gtk-cursor-theme-size=.*/gtk-cursor-theme-size=32/; s/^gtk-error-bell=.*/gtk-error-bell=0/' "$f"
done
gsettings set org.gnome.desktop.interface cursor-theme Windows-10-Big 2>/dev/null || true
gsettings set org.gnome.desktop.interface cursor-size 32 2>/dev/null || true
gsettings set org.gnome.desktop.sound event-sounds false 2>/dev/null || true
"$MONARCH_HOME/bin/monarch-config-apply" || true
monarch keys apply || true
monarch-rise-brand || true
