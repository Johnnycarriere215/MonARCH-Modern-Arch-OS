#!/usr/bin/env bash
# Round 22 (2026-12-21): new themes (Amethyst ASCII, ASCII Hands, Black Moss,
# Narnia), Vantablack replaced by Vantablack v2, Harbor removed (Harbor Dark
# and Harbor Light stay). Abyss, Carbon, Nightshade and Sovereign show their
# last wallpaper as the picker cover.
#  - the Rise theme picker sees themes through ~/.config/omarchy/themes links:
#    add the new ones, drop the dead Harbor link, forget the old cover thumbs
#  - someone on Harbor moves to Harbor Dark, the closest one left
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
settings=${XDG_CONFIG_HOME:-$HOME/.config}/monarch/settings.toml
theme=$(sed -n 's/^[[:space:]]*theme[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$settings" 2>/dev/null | head -n1)
if [[ "$theme" == harbor && ! -f "${XDG_CONFIG_HOME:-$HOME/.config}/monarch/themes/harbor/colors.toml" ]]; then
  "$MONARCH_HOME/bin/monarch-theme-apply" harbor-dark >/dev/null 2>&1 || true
fi
cache="$HOME/.cache/quickshell-theme-picker"
for t in abyss carbon nightshade sovereign vantablack harbor; do rm -f "${cache:?}/${t:?}".*; done
"$MONARCH_HOME/bin/monarch-omarchy-compat" >/dev/null 2>&1 || true
exit 0
