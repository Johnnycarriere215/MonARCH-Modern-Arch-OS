#!/usr/bin/env bash
# Round 10 (2026-12-13): apps follow the theme. GTK 3/4 colours from the theme
# (themes/_templates/gtk3.css, gtk4.css -> monarch-colors.css, loaded by a
# gtk.css that monarch-gtk-sync writes; the old gtk.css is kept as
# gtk.css.before-monarch), GTK light/dark follows the theme, and folder icons
# in the accent colour (monarch-icons: MonARCH-Papirus).
set -uo pipefail
MONARCH_HOME=${MONARCH_HOME:-$HOME/MonARCH-Modern-Arch-OS}
pacman -Q papirus-icon-theme >/dev/null 2>&1 || sudo pacman -S --needed --noconfirm papirus-icon-theme || true
ln -sf "$MONARCH_HOME/bin/monarch-gtk-sync" "$HOME/.local/bin/monarch-gtk-sync"
ln -sf "$MONARCH_HOME/bin/monarch-icons" "$HOME/.local/bin/monarch-icons"
t=$(cat "${XDG_STATE_HOME:-$HOME/.local/state}/monarch/theme" 2>/dev/null)
[[ -n $t ]] && monarch theme apply "$t" || true
"$MONARCH_HOME/bin/monarch-gtk-sync" || true
