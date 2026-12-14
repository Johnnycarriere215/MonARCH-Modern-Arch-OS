# MonARCH first login (installed by the MonARCH ISO into /etc/profile.d).
# On the first console login of a normal user, offer to install MonARCH.
if [ "$(id -u)" -ne 0 ] && [ -t 0 ] && [ ! -e "$HOME/.local/state/monarch/firstboot-done" ] \
   && [ -z "${WAYLAND_DISPLAY:-}" ] && [ ! -d "$HOME/MonARCH-Modern-Arch-OS" ]; then
  printf '\n  Install MonARCH now? It needs the internet and takes 15-40 minutes. [Y/n] '
  read -r a
  mkdir -p "$HOME/.local/state/monarch"
  case "$a" in
    n|N) echo "  Later: curl -fsSL https://raw.githubusercontent.com/Johnnycarriere215/MonARCH-Modern-Arch-OS/main/bootstrap.sh | bash" ;;
    *) touch "$HOME/.local/state/monarch/firstboot-done"
       ping -c1 -W3 archlinux.org >/dev/null 2>&1 || nmtui-connect 2>/dev/null || true
       curl -fsSL https://raw.githubusercontent.com/Johnnycarriere215/MonARCH-Modern-Arch-OS/main/bootstrap.sh | bash ;;
  esac
fi
