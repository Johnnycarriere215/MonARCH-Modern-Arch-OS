#!/usr/bin/env bash
# Round 15 (2026-12-14): bug sweep and plain snapshot names.
#  - monarch-snapshot-setup: pacman snapshots named "Before: Install steam",
#    boot menu shows date | name (asks for your password)
#  - XDG_SESSION_CLASS=user (Nautilus file search), monarch-spawn for bar/OSD
#    restarts, rtkit for PipeWire, doctor fixes
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
for b in monarch-spawn monarch-snap-name monarch-snapshot-setup; do ln -sf "$MONARCH_HOME/bin/$b" "$HOME/.local/bin/$b"; done
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null || true
pacman -Q rtkit >/dev/null 2>&1 || sudo pacman -S --needed --noconfirm rtkit || true
"$MONARCH_HOME/bin/monarch-snapshot-setup" || echo "Run monarch-snapshot-setup later for plain snapshot names."
