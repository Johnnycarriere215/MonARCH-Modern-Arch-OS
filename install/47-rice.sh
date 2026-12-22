#!/usr/bin/env bash
#DESC: Stage 47 — the full MonARCH look: Rise bar, cursor, boot splash, login, lock, icons, keyring, silence
#
# Sourced by bootstrap.sh. Safe to re-run.
#
# Stage 30 marks every migration as already run, because a fresh install is
# meant to come out current. This stage is what makes that true: everything
# the round-4-to-11 migrations did to a running machine, done here once.
# Each piece is best effort: a failure is a warning, never a broken install.
: "${MONARCH_HOME:?install stages run through bootstrap.sh; set MONARCH_HOME to run one standalone}"
source "$MONARCH_HOME/install/_common.sh"

stage_47_shell() {
  # The MonARCH shell (monarch-shell/): the bar, Control Center and panels.
  # monarch-bar-start runs it at login; this stages its plugins for the user.
  "$MONARCH_HOME/bin/monarch-shell" setup >/dev/null \
    || { warn "the MonARCH shell is not set up — Waybar will be used"; return 0; }
  # round or square corners, as settings.toml says (round unless changed)
  "$MONARCH_HOME/bin/monarch-corners" apply >/dev/null 2>&1 || true
  # the everyday settings (Menu > Setup), as settings.toml says
  "$MONARCH_HOME/bin/monarch-setting" apply >/dev/null 2>&1 || true
  ok "MonARCH shell (bar)"
}

stage_47_cursor() {
  # Windows-style cursor at real Windows size: Windows-10 rebuilt in 24-64 px.
  if [[ -d /usr/share/icons/Windows-10 && ! -d "$HOME/.local/share/icons/Windows-10-Big" ]]; then
    bash "$MONARCH_HOME/brand/cursor/build.sh" >/dev/null 2>&1 || warn "could not build Windows-10-Big"
  fi
  if have gsettings && [[ -d "$HOME/.local/share/icons/Windows-10-Big" ]]; then
    gsettings set org.gnome.desktop.interface cursor-theme Windows-10-Big 2>/dev/null || true
    gsettings set org.gnome.desktop.interface cursor-size 32 2>/dev/null || true
  fi
  ok "cursor"
}

stage_47_boot_and_login() {
  info "Boot splash, boot menu and login screen"
  sudo_refresh
  "$MONARCH_HOME/bin/monarch-brand-boot" \
    || warn "boot splash/menu not branded (needs Limine + Plymouth); run monarch-brand-boot later"
  "$MONARCH_HOME/bin/monarch-brand-login" \
    || warn "login screen not branded; tuigreet stays. Run monarch-brand-login later"
}

stage_47_lock_and_apps() {
  "$MONARCH_HOME/bin/monarch-lock" --build >/dev/null 2>&1 || warn "lock screen assets not built"
  "$MONARCH_HOME/bin/monarch-gtk-sync" >/dev/null 2>&1 || warn "GTK colours/icons not synced"
  "$MONARCH_HOME/bin/monarch-omarchy-compat" >/dev/null 2>&1 || true
  systemctl --user daemon-reload 2>/dev/null || true
  enable_user_unit monarch-battery.timer
  enable_user_unit elephant.service   # the launcher's data service
  enable_user_unit walker.service     # the launcher itself, kept running so it opens at once
  enable_user_unit monarch-agentd.service   # the dashboard engine (port 7700, token, Link only)
  # MonARCH's own apps in the launcher (Theme from Image, ...)
  mkdir -p "$HOME/.local/share/applications"
  for f in "$MONARCH_HOME"/share/applications/*.desktop; do
    [[ -f $f ]] && ln -sfn "$f" "$HOME/.local/share/applications/$(basename "$f")"
  done
  # Text and Markdown files open in Notes (Omawrite)
  mkdir -p "${XDG_CONFIG_HOME:-$HOME/.config}"
  xdg-mime default monarch-notes.desktop text/plain text/markdown text/x-markdown 2>/dev/null || true
  ok "lock screen, app colours, icons"
}

stage_47_keyring() {
  # A password store for apps (GitHub Desktop, browsers): GNOME Keyring,
  # unlocked by the login password. Without it they fail with
  # "The name is not activatable".
  local pam=/etc/pam.d/greetd
  [[ -f $pam ]] || return 0
  grep -q pam_gnome_keyring "$pam" && { ok "keyring already unlocks at login"; return 0; }
  sudo_refresh
  sudo cp -n "$pam" "$pam.before-monarch-keyring"
  sudo sed -i '/^auth[[:space:]]\+include[[:space:]]\+system-local-login/a auth       optional     pam_gnome_keyring.so' "$pam"
  echo 'session    optional     pam_gnome_keyring.so auto_start' | sudo tee -a "$pam" >/dev/null
  ok "keyring unlocks at login"
}

stage_47_silence() {
  write_system_file /etc/modprobe.d/monarch-nobeep.conf 0644 <<'EOF'
# MonARCH: no system beep from the PC speaker
blacklist pcspkr
blacklist snd_pcsp
EOF
  sudo modprobe -r pcspkr 2>/dev/null || true
  ok "no system beeps"
}

# Lid = lock, then deep sleep; only the lid and power button wake it.
# Plain snapshot names in the boot menu ("Before: Install steam").
stage_47_snapshot_names() {
  info "Snapshot names"
  "$MONARCH_HOME/bin/monarch-snapshot-setup" || warn "snapshot names not set up; run monarch-snapshot-setup later"
}

stage_47_sleep() {
  info "Lid and sleep"
  "$MONARCH_HOME/bin/monarch-sleep-setup" || warn "sleep settings not applied; run monarch-sleep-setup later"
}

stage_47_rice() {
  stage_47_shell
  stage_47_cursor
  stage_47_boot_and_login
  stage_47_lock_and_apps
  stage_47_keyring
  stage_47_silence
  stage_47_sleep
  [[ ${MONARCH_LIVE:-0} == 1 ]] || stage_47_snapshot_names
}

stage_47_rice
