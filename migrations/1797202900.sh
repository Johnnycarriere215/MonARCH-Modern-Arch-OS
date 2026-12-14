#!/usr/bin/env bash
# Round 13 (2026-12-14): faster launcher, screen zoom, performance mode,
# movable bar widgets, game mute.
#  - monarch-launcher: Super+Space asks the running Walker over D-Bus (~120 ms
#    instead of 200-340 ms); elephant caches the app list (search ~1 ms)
#  - Walker selection wraps top <-> bottom
#  - monarch-zoom + Setup > Screen zoom (monitor scale, every app)
#  - performance mode toggle (Trigger menu); Rise bar polls less in it
#  - Setup > Bar widgets opens Rise's widget panel (on/off, drag to move)
#  - monarch-gamemute: mutes a game while its workspace is not shown
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
for b in monarch-launcher monarch-zoom monarch-gamemute; do
  ln -sf "$MONARCH_HOME/bin/$b" "$HOME/.local/bin/$b"
done
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null || true
"$MONARCH_HOME/bin/monarch-keys-apply" >/dev/null 2>&1 || true
command -v qs >/dev/null && "$MONARCH_HOME/bin/monarch-rise-brand" >/dev/null 2>&1 || true
systemctl --user try-restart elephant 2>/dev/null || true
pgrep -f 'bash .*monarch-gamemute$' >/dev/null || { setsid monarch-gamemute >/dev/null 2>&1 < /dev/null & } || true
