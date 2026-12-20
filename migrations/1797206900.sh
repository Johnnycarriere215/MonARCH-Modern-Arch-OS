#!/usr/bin/env bash
# Round 18 (2026-12-20): the launcher and menu open at once again.
#  - Walker runs as a user service that restarts itself (it used to die with
#    elephant and every Super+Space then cold-started it)
#  - menu search reads a cached list instead of rebuilding it on each key
#  - new commands: monarch-focus, monarch-sets, monarch-nightlight, monarch-phone
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
for b in monarch-setting monarch-focus monarch-sets monarch-nightlight monarch-phone monarch-corners; do
  [[ -f $MONARCH_HOME/bin/$b ]] && ln -sf "$MONARCH_HOME/bin/$b" "$HOME/.local/bin/$b"
done
"$MONARCH_HOME/bin/monarch-config-apply" >/dev/null || true
systemctl --user daemon-reload 2>/dev/null || true
systemctl --user enable walker.service >/dev/null 2>&1 || true
pkill -f 'walker --gapplication-service' 2>/dev/null; sleep 0.3
systemctl --user restart walker.service 2>/dev/null || true
"$MONARCH_HOME/bin/monarch-menu" --search-cache >/dev/null 2>&1 || true
