#!/usr/bin/env bash
# Round 24 (2026-12-21): server mode, local AI, MonARCH Link, the dashboard.
#  - Server mode (monarch server on|off, or F2 at the login screen): same OS
#    and files, a lighter startup (Waybar), the lid closed keeps it running,
#    a 2-minute lock, Kanagawa wallpaper, its own startup apps
#  - Local AI (monarch ai): llama.cpp with a chat model and a coding model,
#    one in memory at a time, switching asks first; on battery all AI work is
#    saved and stopped, and starts again when plugged in
#  - MonARCH Link (monarch link setup, on Tailscale) and remote desktop
#    (Sunshine + Moonlight) with the local screen kept hidden
#  - The dashboard engine (monarch-agentd, port 7700): stats, controls,
#    footage, transcription and edit jobs, chat
#  - monarch game: Godot + Sculta + SoundCraft for making games with AI
# System pieces are installed but nothing changes mode: laptop stays laptop.
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
"$MONARCH_HOME/bin/monarch-config-apply" --quiet >/dev/null || true
"$MONARCH_HOME/bin/monarch-server" install >/dev/null 2>&1 || echo "  server mode: run 'monarch server install' to finish (needs sudo)"
if command -v ufw >/dev/null && command -v tailscale >/dev/null; then
  sudo -n ufw allow in on tailscale0 >/dev/null 2>&1 || true
fi
# the greeter: F2 switches between laptop and server mode at login
if [[ -f /etc/monarch/greeter/shell.qml ]]; then
  sudo -n install -m 644 "$MONARCH_HOME/brand/greeter/shell.qml" /etc/monarch/greeter/shell.qml 2>/dev/null \
    || echo "  login screen: run 'monarch-brand-login' to get the server-mode switch (F2)"
fi
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user enable --now monarch-agentd.service >/dev/null 2>&1 || true
# the idle daemon now comes from monarch-idle-start (server mode has its own)
exit 0
