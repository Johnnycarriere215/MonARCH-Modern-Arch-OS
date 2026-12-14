#!/usr/bin/env bash
# Round 8 (2026-12-13): the logo bleeds live everywhere (boot splash, login,
# lock screen; brand/common/BloodLogo.qml + bleed.json from bloody.py) and the
# MonARCH screensavers (bin/monarch-screensaver: bleed, blood rain, text
# effects) on Super+Ctrl+S, the menu, and hypridle at 3 minutes.
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
pacman -Q python-terminaltexteffects >/dev/null 2>&1 || sudo pacman -S --needed --noconfirm python-terminaltexteffects || true
ln -sf "$MONARCH_HOME/bin/monarch-screensaver" "$HOME/.local/bin/monarch-screensaver"
"$MONARCH_HOME/bin/monarch-lock" --build || true
"$MONARCH_HOME/bin/monarch-config-apply" || true
monarch keys apply || true
# hypridle never re-reads its config: restart it so the new listeners apply
if pgrep -x hypridle >/dev/null; then pkill -x hypridle; sleep 0.3; setsid hypridle >/dev/null 2>&1 < /dev/null & fi
