#!/usr/bin/env bash
# Round 6 (2026-12-13): scenic wallpapers (brand/wallpapers/scenes.sh) for
# MonARCH, four new themes (ember, sakura, glacier, moss), ui.bar colour for
# the Rise bar, dynamic theme list in the menu, and new features: emoji picker
# (Super+.), file search (Super+Ctrl+F), Alt+Tab window switcher, Do Not
# Disturb (Super+Ctrl+D), power profiles (Super+Ctrl+P), OCR (Super+Ctrl+T),
# low-battery warnings (user timer).
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
ln -sf "$MONARCH_HOME/bin/monarch-battery-watch" "$HOME/.local/bin/monarch-battery-watch"
command -v tesseract >/dev/null || monarch pkg add tesseract tesseract-data-eng || true
"$MONARCH_HOME/bin/monarch-config-apply" || true
systemctl --user daemon-reload && systemctl --user enable --now monarch-battery.timer || true
monarch-omarchy-compat || true
monarch keys apply || true
monarch-rise-brand || true
