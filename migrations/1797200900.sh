#!/usr/bin/env bash
# Round 11 (2026-12-13): keyboard menu, keyring, silence.
#  - MonARCH menu on Walker's own menus: Left = back, Right/Enter = open
#    (config/elephant/menus/monarch-menu*.lua, config/walker/config.toml)
#  - elephant restarts never kill the apps it started (KillMode=process drop-in);
#    monarch-app launches each app in its own scope
#  - GNOME Keyring as the system password store (org.freedesktop.secrets),
#    unlocked by the login password via PAM: fixes "The name is not activatable"
#    in GitHub Desktop and any app that saves sign-ins
#  - no system sounds: PC speaker driver off, silent sound theme
# Asks for your password once (sudo). Safe to run again.
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}

echo "==> Snapshot"
sudo snapper -c root create -d "round11-admin-before (keyring, no beep)" --print-number || true

echo "==> GNOME Keyring (the password store apps like GitHub Desktop need)"
sudo pacman -S --needed --noconfirm gnome-keyring

echo "==> Unlock it with your login password (greetd PAM)"
pam=/etc/pam.d/greetd
if [[ -f $pam ]] && ! grep -q pam_gnome_keyring "$pam"; then
  sudo cp -n "$pam" "$pam.before-monarch-keyring"
  sudo sed -i '/^auth[[:space:]]\+include[[:space:]]\+system-local-login/a auth       optional     pam_gnome_keyring.so' "$pam"
  echo 'session    optional     pam_gnome_keyring.so auto_start' | sudo tee -a "$pam" >/dev/null
fi
grep -n keyring "$pam"

echo "==> PC speaker beeps off"
printf '# MonARCH: no system beep from the PC speaker\nblacklist pcspkr\nblacklist snd_pcsp\n' | sudo tee /etc/modprobe.d/monarch-nobeep.conf >/dev/null
sudo modprobe -r pcspkr 2>/dev/null || true
lsmod | grep -q '^pcspkr' && echo "   (pcspkr still loaded; gone after the next boot)" || echo "   pcspkr unloaded"

echo "==> Your settings"
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null 2>&1 || true
systemctl --user daemon-reload
"$MONARCH_HOME/bin/monarch-gtk-sync" || true
mkdir -p "${XDG_STATE_HOME:-$HOME/.local/state}/monarch"
grep -qx 1797200900 "${XDG_STATE_HOME:-$HOME/.local/state}/monarch/migrations-run" 2>/dev/null || echo 1797200900 >> "${XDG_STATE_HOME:-$HOME/.local/state}/monarch/migrations-run"
echo
echo "Done. Log out and back in (or restart) once, so your login password unlocks the new keyring."
echo "Then sign in to GitHub Desktop again."
