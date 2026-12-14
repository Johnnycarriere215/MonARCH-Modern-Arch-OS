#!/usr/bin/env bash
#DESC: Hyprland 0.57 Lua support, snapper user access, base-distro ID_LIKE, start-hyprland
#
# Golden rule 5. Found on the first real install (CachyOS, Hyprland 0.57.2,
# 2026-12-12). What an existing machine will not pick up from `config apply`:
#
#   1. Hyprland >= 0.57 reads only hyprland.lua. config apply now ships
#      hyprland.lua + monarch-compat.lua, but a machine that already has a
#      hyprland.lua (every 0.57 install) keeps it as "yours". If that file is
#      not MonARCH's, back it up to .pre-monarch.bak and install ours.
#   2. snapper refused `snapper -c root list` for the desktop user, so
#      monarch update always died. Add the user to ALLOW_USERS.
#   3. Re-render /etc/os-release (base distro kept in ID_LIKE) and greetd
#      (start-hyprland when present) by re-running those two stage functions.
#   4. bindings.conf is regenerated for the new scratchpad / monitor / menu keys.
#
# Idempotent.

set -euo pipefail
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"

lua="$HOME/.config/hypr/hyprland.lua"
if [[ -f "$lua" ]] && ! grep -q 'monarch-compat.lua' "$lua"; then
  cp -a "$lua" "$lua.pre-monarch.bak"
  install -m 0644 "$MONARCH_HOME/config/hypr/hyprland.lua" "$lua"
  install -m 0644 "$MONARCH_HOME/config/hypr/monarch-compat.lua" "$HOME/.config/hypr/monarch-compat.lua"
fi

if command -v snapper >/dev/null && sudo snapper -c root get-config >/dev/null 2>&1; then
  sudo snapper -c root set-config "ALLOW_USERS=$USER" SYNC_ACL=yes || true
fi

# shellcheck source=/dev/null
source "$MONARCH_HOME/install/_common.sh"
( source "$MONARCH_HOME/install/45-branding.sh" ) || true
( source "$MONARCH_HOME/install/40-services.sh" ) || true

"$MONARCH_HOME/bin/monarch-keys-apply" --no-reload || true
