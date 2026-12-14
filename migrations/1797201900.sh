#!/usr/bin/env bash
# Round 12 (2026-12-14): Caps Lock setting, screen-off/on fix.
#  - monarch-capslock on|off|escape, MonARCH menu > Setup > Caps Lock;
#    ~/.config/hypr/keyboard.conf, sourced after input.conf
#  - hypridle used `hyprctl dispatch dpms on/off`, which Hyprland 0.57 (Lua)
#    rejects: the screen never turned off at 12 min and after_sleep_cmd failed
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
ln -sf "$MONARCH_HOME/bin/monarch-capslock" "$HOME/.local/bin/monarch-capslock"
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null || true
pkill -x hypridle && { setsid hypridle >/dev/null 2>&1 < /dev/null & } || true
