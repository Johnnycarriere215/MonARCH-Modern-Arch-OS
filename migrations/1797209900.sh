#!/usr/bin/env bash
# Round 21 (2026-12-21): everything with the keyboard.
#  - new commands: monarch-app-remove (Menu › Remove › App), monarch-displays
#    (Setup › Monitors), monarch-bar-widgets (Setup › Bar widgets)
#  - new keys: Super+Alt+, acts on the latest notification, Super+Ctrl+,
#    brings back the last dismissed one (regenerated only if you have not made
#    your own keymap; with your own, add them from schema/keybinds.toml)
#  - Setup › Bluetooth and Audio use bluetui and wiremix when they are installed
#    (sudo pacman -S bluetui wiremix); until then the old windows open
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
for c in monarch-app-remove monarch-displays monarch-bar-widgets monarch-notify-act; do
  ln -sf "$MONARCH_HOME/bin/$c" "$HOME/.local/bin/$c"
done
if [[ ! -f ${XDG_CONFIG_HOME:-$HOME/.config}/monarch/keybinds.toml ]]; then
  "$MONARCH_HOME/bin/monarch" keys apply >/dev/null 2>&1 || true
fi
"$MONARCH_HOME/bin/monarch-menu" --search-cache >/dev/null 2>&1 || true
exit 0
