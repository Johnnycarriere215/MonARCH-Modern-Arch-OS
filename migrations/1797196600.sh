#!/usr/bin/env bash
# Round 7b (2026-12-13): MonARCH lock screen (Quickshell, brand/lock/, with a
# hyprlock fallback via misc:allow_session_lock_restore) on Super+Escape, the
# menu and hypridle; Super+Alt+A volume pop-up (brand/volume/).
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
ln -sf "$MONARCH_HOME/bin/monarch-lock" "$HOME/.local/bin/monarch-lock"
ln -sf "$MONARCH_HOME/bin/monarch-volume" "$HOME/.local/bin/monarch-volume"
"$MONARCH_HOME/bin/monarch-lock" --build || true
"$MONARCH_HOME/bin/monarch-config-apply" || true
monarch keys apply || true
