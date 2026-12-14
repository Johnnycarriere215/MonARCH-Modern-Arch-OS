#!/usr/bin/env bash
#DESC: hyprpaper 0.8 config, OSD keys, picker keys, calmer animations, MonARCH theme, fastfetch logo
#
# Golden rule 5 (2026-12-13, CachyOS):
#   1. hyprpaper 0.8 ignores `preload`/`wallpaper = mon, path`: the desktop
#      was black at login. Regenerate hyprpaper.conf in the block format.
#   2. Volume/brightness keys go through swayosd-client (on-screen pop-ups);
#      Super+Ctrl+Shift+Space / Super+Ctrl+Space open the theme / wallpaper
#      pickers. Keys are regenerated.
#   3. Theme apply re-renders the new swayosd template.
#   4. fastfetch logo is the Delta Corps wordmark (stage 45 re-run).
#   5. Rise tweaks (logo, window-aware workspace dots) re-applied.
# Idempotent.
set -euo pipefail
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null
bg=$(sed -n 's/^\(preload\|wallpaper\) *= *,\{0,1\} *\(\/.*\)$/\2/p' "$HOME/.config/hypr/hyprpaper.conf" 2>/dev/null | head -n1)
[[ -n "$bg" && -f "$bg" ]] && "$MONARCH_HOME/bin/monarch-background-set" "$bg" >/dev/null || true
"$MONARCH_HOME/bin/monarch-keys-apply" >/dev/null || true
t=$("$MONARCH_HOME/bin/monarch-theme-current" 2>/dev/null || true)
[[ -n "$t" ]] && "$MONARCH_HOME/bin/monarch-theme-apply" "$t" >/dev/null || true
"$MONARCH_HOME/bin/monarch-omarchy-compat" >/dev/null || true
[[ -d "$HOME/.config/quickshell/bar" ]] && "$MONARCH_HOME/bin/monarch-rise-brand" >/dev/null || true
if sudo -n true 2>/dev/null; then
  ( source "$MONARCH_HOME/install/_common.sh" && source "$MONARCH_HOME/install/45-branding.sh" && stage_45_fastfetch ) >/dev/null 2>&1 || true
fi
