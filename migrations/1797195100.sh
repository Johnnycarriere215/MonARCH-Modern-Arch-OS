#!/usr/bin/env bash
# Round 7 (2026-12-13): the bloody boot splash (brand/plymouth/bloody.py: the
# MonARCH logo fades in, bleeds, drops fall and splash, glow beats), a matching
# Limine menu, and a new login screen that continues the splash (bleeding
# logo, crimson smoke, glass card). Both need sudo, so they only run when it
# is available without a password; otherwise run them by hand:
#   monarch-brand-boot     monarch-brand-login
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
if sudo -n true 2>/dev/null; then
  "$MONARCH_HOME/bin/monarch-brand-boot" || true
  "$MONARCH_HOME/bin/monarch-brand-login" || true
else
  echo "Round 7: run monarch-brand-boot and monarch-brand-login to install the new splash and login screen."
fi
