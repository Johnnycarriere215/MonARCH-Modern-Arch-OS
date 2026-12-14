#!/usr/bin/env bash
# Round 9 (2026-12-13): polish. hyprlock fallback dressed like the MonARCH lock
# (needs ~/.local/share/monarch/lock/logo.png), kanagawa accent -> Kanagawa red,
# Rise: valid Lua probe for workspace clicks + tray button fix, screensaver
# kitty starts full screen, monarch-fetch keeps a logo in narrow terminals.
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
"$MONARCH_HOME/bin/monarch-lock" --build || true
"$MONARCH_HOME/bin/monarch-rise-brand" || true
"$MONARCH_HOME/bin/monarch-config-apply" || true
[[ $(cat "${XDG_STATE_HOME:-$HOME/.local/state}/monarch/theme" 2>/dev/null) == kanagawa ]] && monarch theme apply kanagawa || true
