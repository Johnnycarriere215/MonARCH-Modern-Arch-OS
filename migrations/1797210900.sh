#!/usr/bin/env bash
# Round 21b (2026-12-21): menu search puts the page's own entries (Setup,
# Style, ...) first when they match, in a slim accent "Top result" card,
# with the other results below it.
#  - new row template config/walker/themes/monarch/item_menus-monarch-search.xml
#  - its style lives in the theme's launcher stylesheet, so the theme is
#    rendered again (same theme, nothing else changes)
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
"$MONARCH_HOME/bin/monarch-config-apply" --quiet || true
settings=${XDG_CONFIG_HOME:-$HOME/.config}/monarch/settings.toml
theme=$(sed -n 's/^[[:space:]]*theme[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$settings" 2>/dev/null | head -n1)
"$MONARCH_HOME/bin/monarch-theme-apply" "${theme:-monarch}" >/dev/null 2>&1 || true
systemctl --user try-restart walker.service elephant.service >/dev/null 2>&1 || true
exit 0
