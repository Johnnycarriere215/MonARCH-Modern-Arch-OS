#!/usr/bin/env bash
#DESC: Build the MonARCH live installer ISO (Arch releng + monarch-install)
#
#   sudo bash iso/build.sh            -> out/monarch-<date>-x86_64.iso
#
# Needs root (mkarchiso), ~3 GB free and the internet. Runs unattended.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "run with sudo"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd); repo=$(dirname "$here")
owner=${SUDO_USER:-root}
base=${MONARCH_ISO_DIR:-/home/$owner/MonARCH-iso}
work=$base/work; out=$base/out; prof=$base/profile
mkdir -p "$base"; exec > >(tee "$base/build.log") 2>&1
echo "==> $(date)  MonARCH ISO build"

pacman -S --needed --noconfirm archiso
rm -rf "$work" "$prof"; mkdir -p "$out"
cp -r /usr/share/archiso/configs/releng "$prof"

# Plain Arch package repos and a private package cache, whatever this build
# machine uses: a CachyOS host would otherwise put its own (x86-64-v3) packages
# on the ISO. Nothing under /etc on the build machine is changed.
if grep -q '^Server.*archlinux' /etc/pacman.d/mirrorlist 2>/dev/null; then
  grep '^Server' /etc/pacman.d/mirrorlist > "$base/mirrorlist"
else
  printf '%s\n' 'Server = https://geo.mirror.pkgbuild.com/$repo/os/$arch' \
                 'Server = https://mirrors.kernel.org/archlinux/$repo/os/$arch' > "$base/mirrorlist"
fi
mkdir -p "$base/pkgcache"
cat > "$base/pacman.conf" <<CONF
[options]
HoldPkg = pacman glibc
Architecture = x86_64
CacheDir = $base/pkgcache/
ParallelDownloads = 5
SigLevel = Required DatabaseOptional
LocalFileSigLevel = Optional
[core]
Include = $base/mirrorlist
[extra]
Include = $base/mirrorlist
CONF
cp "$base/pacman.conf" "$prof/pacman.conf"

# MonARCH pieces
cp -r "$here/airootfs/." "$prof/airootfs/"
install -Dm644 "$repo/brand/monarch.ascii" "$prof/airootfs/usr/share/monarch/monarch.ascii"
printf '%s\n' git curl >> "$prof/packages.x86_64"
date=$(date +%Y.%m.%d)
sed -i \
  -e "s/^iso_name=.*/iso_name=\"monarch\"/" \
  -e "s/^iso_label=.*/iso_label=\"MONARCH_$(date +%Y%m)\"/" \
  -e "s/^iso_publisher=.*/iso_publisher=\"MonARCH <https:\/\/github.com\/Johnnycarriere215\/MonARCH-Modern-Arch-OS>\"/" \
  -e "s/^iso_application=.*/iso_application=\"MonARCH live installer\"/" \
  -e "s/^iso_version=.*/iso_version=\"$date\"/" \
  "$prof/profiledef.sh"
grep -q 'monarch-install' "$prof/profiledef.sh" || \
  sed -i 's|^file_permissions=(|file_permissions=(\n  ["/usr/local/bin/monarch-install"]="0:0:755"|' "$prof/profiledef.sh"

mkarchiso -v -w "$work" -o "$out" "$prof"
rm -rf "$work"
cd "$out"; iso=$(ls -t monarch-*.iso | head -1)
sha256sum "$iso" > "$iso.sha256"
chown -R "$owner:" "$base"
echo "==> DONE $out/$iso ($(du -h "$iso" | cut -f1))"
