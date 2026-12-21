#!/usr/bin/env bash
# Round 20 (2026-12-20): themes.
#  - monarch's moon wallpaper is now its first (monarch-moon.jpg -> 00-moon.jpg)
#  - each theme remembers the last wallpaper used with it
#  - removed: midnight, parchment, glacier, ember, sakura, moss
#  - added: abyss, nightshade, carbon, sovereign
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
state=${XDG_STATE_HOME:-$HOME/.local/state}/monarch
settings=${XDG_CONFIG_HOME:-$HOME/.config}/monarch/settings.toml
old=$MONARCH_HOME/themes/monarch/backgrounds/monarch-moon.jpg
new=$MONARCH_HOME/themes/monarch/backgrounds/00-moon.jpg

# The renamed wallpaper: whoever had it set keeps it.
if grep -qsF "$old" "$state/background" "${XDG_CONFIG_HOME:-$HOME/.config}/hypr/hyprpaper.conf"; then
  "$MONARCH_HOME/bin/monarch-background-set" "$new" >/dev/null 2>&1 || true
fi

# On a removed theme: move to monarch (its wallpaper memory starts fresh).
theme=$(sed -n 's/^[[:space:]]*theme[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$settings" 2>/dev/null | head -n1)
case $theme in
  midnight|parchment|glacier|ember|sakura|moss)
    "$MONARCH_HOME/bin/monarch-theme-apply" monarch >/dev/null 2>&1 || true ;;
esac

# Links left pointing at the removed themes' folders.
"$MONARCH_HOME/bin/monarch-omarchy-compat" >/dev/null 2>&1 || true
exit 0
