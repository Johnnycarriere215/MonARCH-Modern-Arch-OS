#!/usr/bin/env bash
# Round 19 (2026-12-20): an instant-replay buffer (Glint and the like) is not a
# recording. The bar no longer shows one as "recording for 10 hours", and
# Super+Ctrl+R / Menu › Trigger › Stop recording no longer end it.
#  - new command: monarch-recording (the one place that decides)
#  - the bar's plugins are re-staged so this and the focus timer reach them
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
ln -sf "$MONARCH_HOME/bin/monarch-recording" "$HOME/.local/bin/monarch-recording"
if [[ -d "${XDG_CONFIG_HOME:-$HOME/.config}/omarchy/plugins/hancore.shibumi.bar" ]]; then
  "$MONARCH_HOME/bin/monarch-shell" setup >/dev/null 2>&1 || true
  "$MONARCH_HOME/bin/monarch-shell" status >/dev/null 2>&1 \
    && "$MONARCH_HOME/bin/monarch-shell" restart >/dev/null 2>&1 || true
fi
exit 0
