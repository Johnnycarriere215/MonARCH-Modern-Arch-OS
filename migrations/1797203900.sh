#!/usr/bin/env bash
# Round 13b (2026-12-14): the Rise wallpaper picker kept the previous theme's
# wallpapers when opened during (or right after) a theme switch. Re-patch Rise
# so it re-scans when the theme changes; monarch-theme-apply now repoints the
# picker's folder first instead of last.
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
command -v qs >/dev/null && "$MONARCH_HOME/bin/monarch-rise-brand" >/dev/null 2>&1 || true
rm -f "${XDG_CACHE_HOME:-$HOME/.cache}/quickshell-scan-wallpaper"
