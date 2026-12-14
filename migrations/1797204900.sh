#!/usr/bin/env bash
# Round 14 (2026-12-14): lid and sleep, night light removed, Window style menu.
#  - monarch-sleep-setup: logind waits up to 10 s for the lock before sleeping
#    (5 s ran out: the laptop slept unlocked and woke to a black screen), deep
#    sleep, only lid/power button wake it (asks for your password)
#  - monarch-sleep-log: battery used per sleep and what woke it (hypridle)
#  - night light (hyprsunset) removed
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
for b in monarch-sleep-setup monarch-sleep-log; do ln -sf "$MONARCH_HOME/bin/$b" "$HOME/.local/bin/$b"; done
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null || true
"$MONARCH_HOME/bin/monarch-keys-apply" >/dev/null 2>&1 || true
pkill -x hyprsunset 2>/dev/null || true
# Restart hypridle through Hyprland, inside the login session (started from
# anywhere else, its "lock the session" before sleep locks nothing).
pkill -x hypridle && { sleep 0.5; hyprctl dispatch 'hl.dsp.exec_cmd("hypridle")' >/dev/null 2>&1; } || true
"$MONARCH_HOME/bin/monarch-sleep-setup" || echo "Run monarch-sleep-setup later to finish the lid/sleep settings."
