#!/usr/bin/env bash
#DESC: First-boot fixes: session PATH/XDG env, no forced maximize, sharp XWayland, Rise V2 + MonARCH logo
#
# Golden rule 5. Found on the first real boot into MonARCH on CachyOS
# (2026-12-13):
#
#   1. greetd starts Hyprland with a bare PATH, so every ~/.local/bin command
#      in autostart (the bar, the menu on Super+Alt+Space) silently failed.
#      hyprland.lua now prepends ~/.local/bin and sets the XDG base dirs.
#   2. Apps started by systemd services (elephant → launcher) missed the
#      Wayland env and ran blurry under XWayland: autostart now exports the
#      whole env and restarts elephant after it.
#   3. kitty 0.51 asks to start maximized and covered every other window:
#      windows.conf suppresses maximize requests.
#   4. xwayland.force_zero_scaling, Chrome/Chromium Wayland flag files,
#      kitty font.conf include.
#   5. Rise bar: rise_layout = "v2" in settings.toml, MonARCH wordmark.
#
# config apply ships 1, 2, 3 and 4. This adds the settings key and the logo.
# The boot splash / boot menu / login screen are opt-in (they need sudo):
# monarch-brand-boot and monarch-brand-login. Idempotent.
set -euo pipefail
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"

"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null

settings="${XDG_CONFIG_HOME:-$HOME/.config}/monarch/settings.toml"
if [[ -f "$settings" ]] && ! grep -q '^rise_layout' "$settings"; then
  sed -i '/^bar *=/a rise_layout = "v2"   # Rise layout: "v1" classic, "v2" compact (Shibumi-style)' "$settings"
fi
[[ -d "$HOME/.config/quickshell/bar" ]] && "$MONARCH_HOME/bin/monarch-rise-brand" >/dev/null || true
