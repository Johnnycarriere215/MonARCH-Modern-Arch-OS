#!/usr/bin/env bash
# Round 23 (2026-12-21): Theme from Image, and Delete in the theme picker.
#  - "Theme from Image" (bin/monarch-theme-maker) in the launcher: MonARCH's
#    own app entries (share/applications) are linked into
#    ~/.local/share/applications
#  - Delete on a theme in the Rise theme picker (Super+Ctrl+Shift+Space) asks
#    "Are you sure?" and deletes it: the Rise patch is applied again and the
#    bar restarted, if Rise is the bar
: "${MONARCH_HOME:?migrations run through monarch-migrate; set MONARCH_HOME to run one standalone}"
mkdir -p "$HOME/.local/share/applications"
for f in "$MONARCH_HOME"/share/applications/*.desktop; do
  [[ -f $f ]] && ln -sfn "$f" "$HOME/.local/share/applications/$(basename "$f")"
done
"$MONARCH_HOME/bin/monarch-omarchy-compat" >/dev/null 2>&1 || true
if [[ -d "$HOME/.config/quickshell/bar" ]]; then
  "$MONARCH_HOME/bin/monarch-rise-brand" >/dev/null 2>&1 || true
  if pgrep -f 'qs -n -p .*quickshell/bar/shell.qml' >/dev/null; then
    pkill -f 'qs -n -p .*quickshell/bar/shell.qml' || true
    sleep 0.5
    "$MONARCH_HOME/bin/monarch-spawn" "$MONARCH_HOME/bin/monarch-bar-start" >/dev/null 2>&1 || true
  fi
fi
systemctl --user try-restart elephant.service >/dev/null 2>&1 || true
exit 0
