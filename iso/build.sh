#!/usr/bin/env bash
#DESC: Build the MonARCH live USB: try the desktop, or install it (erases a drive)
#
#   sudo bash iso/build.sh            -> ~/MonARCH-iso/out/monarch-<date>-x86_64.iso
#
# Needs root (mkarchiso), about 15 GB free and the internet. Runs unattended.
#
# What it makes:
#   - boots straight into the full MonARCH desktop from the USB stick, as a
#     live session that changes nothing on the computer
#   - Try boots to the desktop with a short note; Install goes to the warnings
#   - the installer (Calamares) with MonARCH's look, on the CachyOS base:
#     CachyOS's kernel, repos and tuned packages, MonARCH everywhere you look
#
# The AUR packages MonARCH uses (walker, elephant, ...) are taken prebuilt from
# the build user's paru cache, so neither the live USB nor a fresh install
# builds anything. Run `paru -S <name>` first for any it reports missing.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "run with sudo"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd); repo=$(dirname "$here")
owner=${SUDO_USER:-root}; owner_home=$(getent passwd "$owner" | cut -d: -f6)
base=${MONARCH_ISO_DIR:-$owner_home/MonARCH-iso}
work=$base/work; out=$base/out; prof=$base/profile; share=$prof/airootfs/usr/share/monarch-iso
mkdir -p "$base"; exec > >(tee "$base/build.log") 2>&1
echo "==> $(date)  MonARCH live USB build"
manifest() { sed -e 's/#.*//' -e 's/[[:space:]]\+$//' -e 's/^[[:space:]]\+//' "$1" | grep -v '^$' || true; }

pacman -S --needed --noconfirm archiso git imagemagick grub   # grub: the USB stick's UEFI boot menu (nothing is installed to this computer's boot)
# a build that was stopped can leave /proc, /sys, ... mounted inside the work
# folder: unmount them first, or rm -rf would wander into them
{ findmnt -rn -o TARGET | grep -F "$work/" || true; } | sort -r | while read -r m; do umount -l "$m"; done
rm -rf "$work" "$prof"; mkdir -p "$out"
cp -r /usr/share/archiso/configs/releng "$prof"

# ---- the releng parts MonARCH does not want --------------------------------
# NetworkManager runs the network (systemd-networkd + iwd would fight it), and
# greetd owns tty1 (releng logs root in there).
w=$prof/airootfs/etc/systemd/system
rm -f "$w"/multi-user.target.wants/{iwd,systemd-networkd,systemd-resolved,sshd,livecd-talk,choose-mirror}.service \
      "$w"/sockets.target.wants/systemd-networkd.socket \
      "$w"/network-online.target.wants/systemd-networkd-wait-online.service \
      "$w"/dbus-org.freedesktop.network1.service "$w"/dbus-org.freedesktop.resolve1.service \
      "$prof"/airootfs/etc/motd "$prof"/airootfs/etc/resolv.conf
rm -rf "$w"/getty@tty1.service.d "$w"/cloud-init.target.wants "$prof"/airootfs/etc/systemd/network
rm -f "$prof"/efiboot/loader/entries/02-archiso-speech-linux.conf
# releng packages that the desktop replaces or that only the text installer used
sed -i -E '/^(archinstall|grml-zsh-config|iwd|livecd-sounds|espeakup|brltty|cloud-init|openssh|systemd-resolvconf)$/d' "$prof/packages.x86_64"

# ---- package repos ---------------------------------------------------------
# Plain Arch plus CachyOS's generic x86-64 repo: the USB stick must boot on any
# 64-bit PC, so no -v3/-v4 packages here. The installer picks the fastest set
# for the computer it installs onto. Nothing under /etc on this machine changes.
mkdir -p "$base/pkgcache" "$base/repo"
# This machine's ranked Arch mirrors first (one slow mirror must not stop the
# build), then two well-known fallbacks.
{ grep -h '^Server' /etc/pacman.d/mirrorlist 2>/dev/null | grep -v cachyos || true
  printf '%s\n' 'Server = https://geo.mirror.pkgbuild.com/$repo/os/$arch' \
                'Server = https://mirrors.kernel.org/archlinux/$repo/os/$arch'; } | awk '!s[$0]++' > "$base/mirrorlist"
cachy_ml=/etc/pacman.d/cachyos-mirrorlist
[[ -r $cachy_ml ]] || { printf 'Server = https://mirror.cachyos.org/repo/$arch/$repo\n' > "$base/cachyos-mirrorlist"; cachy_ml=$base/cachyos-mirrorlist; }

# AUR packages, prebuilt, as a local repo
rm -f "$base"/repo/*
missing=()
# Only Arch's and CachyOS's generic repos count as "a real repo": a package this
# machine gets from anywhere else (an extra repo, the AUR) goes on the stick.
mkdir -p "$base/sync"
cat > "$base/repos.conf" <<CONF
[options]
Architecture = x86_64
DBPath = $base/sync
SigLevel = Never
[cachyos]
Include = $cachy_ml
[core]
Include = $base/mirrorlist
[extra]
Include = $base/mirrorlist
[multilib]
Include = $base/mirrorlist
CONF
pacman --config "$base/repos.conf" -Sy >/dev/null
real=$(pacman --config "$base/repos.conf" -Sl | awk '{print $2}')
while read -r p; do
  grep -qx "$p" <<<"$real" && continue                  # in a real repo: nothing to do
  v=$(pacman -Q "$p" 2>/dev/null | awk '{print $2}') || true
  f=$(ls -t "$owner_home"/.cache/paru/clone/*/"$p-${v:-*}"-*.pkg.tar.zst \
            /var/cache/pacman/pkg/"$p-${v:-*}"-*.pkg.tar.zst 2>/dev/null | head -1) || true
  if [[ -n $f ]]; then cp "$f" "$base/repo/"; echo "  aur: $(basename "$f")"; else missing+=("$p"); fi
done < <(manifest "$repo/packages/aur.packages")
[[ ${#missing[@]} -eq 0 ]] || { echo "Build these first (paru -S ${missing[*]}), then run this again."; exit 1; }

# MonARCH's own apps (MonARCH Code, Suite, Notes, Calculator), packaged from
# their GitHub releases or source (packages/pkgbuilds), go on the stick the same way.
# (built as you into a folder of yours: makepkg refuses to run as root)
apps=$(sudo -u "$owner" mktemp -d); built_apps=()
while read -r p; do
  sudo -u "$owner" env MONARCH_HOME="$repo" bash "$repo/bin/monarch-app-build" "$p" --out "$apps" \
    && built_apps+=("$p") \
    || echo "  skipped $p: its release could not be downloaded (a private repo?); the installed system retries it"
done < <(manifest "$repo/packages/monarch-apps.packages")
cp "$apps"/*.pkg.tar.zst "$base/repo/" 2>/dev/null; rm -rf "$apps"

# The installer (cachyos-calamares) is linked against one exact version of the
# partitioning library kpmcore. When Arch moves kpmcore on before CachyOS
# rebuilds the installer, the installer will not even start. Then the newest
# Arch kpmcore that matches goes on the stick (the live system only; the
# installed system never gets it), signature checked against Arch's keys.
pacman --config "$base/repos.conf" --cachedir "$base/pkgcache" -Swdd --noconfirm cachyos-calamares kpmcore >/dev/null
unpack() { mkdir -p "$base/so"; rm -rf "$base/so"/*; bsdtar -xf "$1" -C "$base/so" usr/bin usr/lib 2>/dev/null || true; }
cal=$(ls "$base"/pkgcache/cachyos-calamares-[0-9]*.pkg.tar.zst | sort -V | tail -1); unpack "$cal"
need=$(readelf -d "$base"/so/usr/bin/calamares "$base"/so/usr/lib/libcalamares*.so* 2>/dev/null | grep -oE 'libkpmcore\.so\.[0-9]+' | sort -u | head -1)
kpm=$(ls "$base"/pkgcache/kpmcore-[0-9]*.pkg.tar.zst | sort -V | tail -1)   # by version: the cache may hold older ones
if [[ -n $need ]] && ! bsdtar -tf "$kpm" | grep -q "usr/lib/$need\$"; then
  echo "  installer needs $need; the repos' kpmcore has $(bsdtar -tf "$kpm" | grep -oE 'libkpmcore\.so\.[0-9]+$' | head -1). Looking in Arch's archive..."
  url=https://archive.archlinux.org/packages/k/kpmcore
  found=
  for f in $(curl -fsSL "$url/" | grep -oE 'kpmcore-[0-9][^"]*-x86_64\.pkg\.tar\.zst"' | tr -d '"' | grep -vE -- '-[0-9]+\.[0-9]+\.[89][0-9]-' | sort -rV); do   # no betas (.80/.90)
    curl -fsSL -o "$base/repo/$f" "$url/$f" && curl -fsSL -o "$base/repo/$f.sig" "$url/$f.sig" || continue
    if bsdtar -tf "$base/repo/$f" | grep -q "usr/lib/$need\$" && pacman-key --verify "$base/repo/$f.sig" "$base/repo/$f" >/dev/null 2>&1; then
      found=$f; break
    fi
    rm -f "$base/repo/$f" "$base/repo/$f.sig"
  done
  [[ -n $found ]] || { echo "No kpmcore with $need found; the installer would not start."; exit 1; }
  rm -f "$base/repo/$found.sig"
  echo "  using $found for the installer"
fi
repo-add -q "$base/repo/monarch-aur.db.tar.gz" "$base"/repo/*.pkg.tar.zst

cat > "$prof/pacman.conf" <<CONF
[options]
HoldPkg = pacman glibc
Architecture = x86_64
CacheDir = $base/pkgcache/
CacheDir = /var/cache/pacman/pkg/
ParallelDownloads = 5
DisableDownloadTimeout
SigLevel = Required DatabaseOptional
LocalFileSigLevel = Optional
[monarch-aur]
SigLevel = Optional TrustAll
Server = file://$base/repo
[cachyos]
Include = $cachy_ml
[core]
Include = $base/mirrorlist
[extra]
Include = $base/mirrorlist
[multilib]
Include = $base/mirrorlist
CONF

# ---- what goes on the stick ------------------------------------------------
{
  echo; echo "# ---- MonARCH ----"
  manifest "$repo/packages/base.packages"
  manifest "$repo/packages/aur.packages"
  printf '%s\n' "${built_apps[@]}"
  # the installer and what it needs on the live system
  printf '%s\n' cachyos-calamares cachyos-keyring cachyos-mirrorlist \
    cachyos-v3-mirrorlist cachyos-v4-mirrorlist cachyos-rate-mirrors chwd \
    zenity git curl rsync gptfdisk btrfs-progs paru
} >> "$prof/packages.x86_64"
awk '!seen[$0]++' "$prof/packages.x86_64" > "$prof/p" && mv "$prof/p" "$prof/packages.x86_64"

cp -r "$here/airootfs/." "$prof/airootfs/"
mkdir -p "$share"
# MonARCH itself, as committed (what you push is what gets installed)
# (as tar archives: mkarchiso resets every copied file to 0644, which would
# leave every MonARCH script unrunnable; customize_airootfs.sh unpacks them)
rm -rf "$base/source"
git -c safe.directory="$repo" -c safe.directory="$repo/.git" clone -q --depth 1 "file://$repo" "$base/source"
git -C "$base/source" remote set-url origin https://github.com/Johnnycarriere215/MonARCH-Modern-Arch-OS.git
tar -C "$base" -cf "$share/source.tar" source
cp -r "$base/repo" "$share/repo"
# boot menu wallpaper for the installed system's Limine
chown "$owner:" "$base"
sudo -u "$owner" bash "$repo/brand/limine/build.sh" "$base/limine-splash.png" >/dev/null
install -Dm644 "$base/limine-splash.png" "$share/limine-splash.png"
install -Dm644 "$repo/brand/monarch.ascii" "$prof/airootfs/usr/share/monarch/monarch.ascii"
# the installer's logo, window icon and welcome picture
b=$share/calamares/branding/monarch
# (the crown and the bloody wordmark from the boot splash)
ply=$base/ply; rm -rf "$ply"; sudo -u "$owner" bash "$repo/brand/plymouth/build.sh" "$ply" >/dev/null
magick "$ply/crown.png" -trim +repage "$base/crown.png"
magick -size 256x256 xc:'#0e0c10' \( "$base/crown.png" -resize 190x190 \) -gravity center -composite "$b/icon.png"
magick -size 160x160 xc:'#0e0c10' \( "$base/crown.png" -resize 118x118 \) -gravity center -composite "$b/logo.png"
magick "$ply/body.png" "$(ls "$ply"/drip-*.png | sort | tail -1)" -background none -append -trim +repage -resize 900x "$b/welcome.png"

# ---- boot menu: two clear choices, under the MonARCH logo ----------------
# UEFI boots GRUB (not systemd-boot, which is text only) with a MonARCH theme:
# the bloody wordmark on the dark background, "Try" and "Install", a short
# countdown, no beep. The theme folder sits in the profile's grub/ folder,
# which archiso copies to /boot/grub on the stick.
sed -i "s/'uefi.systemd-boot'/'uefi.grub'/" "$prof/profiledef.sh"
t=$prof/grub/themes/monarch; mkdir -p "$t"
magick -size 1920x1080 xc:'#0e0c10' \
  \( -size 1920x1080 radial-gradient:'#2a0c12'-'#0e0c10' \) -compose over -composite \
  \( "$b/welcome.png" -resize 860x \) -gravity north -geometry +0+150 -compose over -composite \
  -depth 8 "PNG24:$t/background.png"
# (GRUB reads only plain 8-bit RGB pictures: a 16-bit or palette PNG comes out
# as coloured rings or not at all, hence -depth 8 and PNG24)
magick -size 8x8 xc:'#2a1418' -depth 8 "PNG24:$t/select_c.png"
magick -size 6x8 xc:'#d0343f' -depth 8 "PNG24:$t/select_w.png"
magick -size 1x8 xc:'#2a1418' -depth 8 "PNG24:$t/select_e.png"
font=$(fc-match -f '%{file}' 'Adwaita Sans:style=Regular'); [[ -f $font ]] || font=$(fc-match -f '%{file}' 'sans')
grub-mkfont -n MonARCH -s 26 -o "$t/monarch-26.pf2" "$font"
grub-mkfont -n MonARCH -s 18 -o "$t/monarch-18.pf2" "$font"
cat > "$t/theme.txt" <<'THEME'
# MonARCH USB boot menu
title-text: ""
desktop-image: "background.png"
desktop-image-scale-method: "crop"
desktop-color: "#0e0c10"
terminal-font: "MonARCH Regular 18"
message-font: "MonARCH Regular 18"
message-color: "#a9a1ab"

+ boot_menu {
  left = 32%
  top = 60%
  width = 36%
  height = 22%
  item_font = "MonARCH Regular 26"
  item_color = "#a9a1ab"
  selected_item_font = "MonARCH Regular 26"
  selected_item_color = "#ffffff"
  item_height = 56
  item_padding = 22
  item_spacing = 12
  icon_width = 0
  icon_height = 0
  item_icon_space = 0
  selected_item_pixmap_style = "select_*.png"
  scrollbar = false
}

+ label {
  id = "__timeout__"
  left = 0
  top = 86%
  width = 100%
  align = "center"
  font = "MonARCH Regular 18"
  color = "#6d6670"
  text = "Trying MonARCH in %d s"
}

+ label {
  left = 0
  top = 91%
  width = 100%
  align = "center"
  font = "MonARCH Regular 18"
  color = "#4f4852"
  text = "Up / Down to choose, Enter to start"
}
THEME
grubtheme='insmod all_video
insmod gfxterm
insmod png
set gfxmode=auto
terminal_input console
terminal_output gfxterm
loadfont ($root)/boot/grub/themes/monarch/monarch-18.pf2
loadfont ($root)/boot/grub/themes/monarch/monarch-26.pf2
set theme=($root)/boot/grub/themes/monarch/theme.txt
set menu_color_normal=light-gray/black
set menu_color_highlight=white/red'
cat > "$prof/grub/grub.cfg" <<GRUB
# MonARCH USB stick (UEFI)
insmod part_gpt
insmod part_msdos
insmod fat
insmod iso9660
insmod udf
$grubtheme

set default=try
set timeout=10
set timeout_style=menu

menuentry "Try MonARCH" --id try {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/%ARCH%/vmlinuz-linux archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% %KERNEL_PARAMS%
    initrd /%INSTALL_DIR%/boot/%ARCH%/initramfs-linux.img
}

menuentry "Install MonARCH" --id install {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/%ARCH%/vmlinuz-linux archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% %KERNEL_PARAMS% monarch.install=1
    initrd /%INSTALL_DIR%/boot/%ARCH%/initramfs-linux.img
}
GRUB
# booting the .iso file from another GRUB (Ventoy and the like): same two choices
cat > "$prof/grub/loopback.cfg" <<'LOOP'
search --no-floppy --set=archiso_img_dev --file "${iso_path}"
probe --set archiso_img_dev_uuid --fs-uuid "${archiso_img_dev}"
set default=try
set timeout=10
menuentry "Try MonARCH" --id try {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/%ARCH%/vmlinuz-linux archisobasedir=%INSTALL_DIR% img_dev=UUID=${archiso_img_dev_uuid} img_loop="${iso_path}" %KERNEL_PARAMS%
    initrd /%INSTALL_DIR%/boot/%ARCH%/initramfs-linux.img
}
menuentry "Install MonARCH" --id install {
    set gfxpayload=keep
    linux /%INSTALL_DIR%/boot/%ARCH%/vmlinuz-linux archisobasedir=%INSTALL_DIR% img_dev=UUID=${archiso_img_dev_uuid} img_loop="${iso_path}" %KERNEL_PARAMS% monarch.install=1
    initrd /%INSTALL_DIR%/boot/%ARCH%/initramfs-linux.img
}
LOOP
# BIOS (syslinux): the same logo as its background, the same two choices.
# The live session works; installing needs UEFI, and the installer says so.
magick -size 640x480 xc:'#0e0c10' \( "$b/welcome.png" -resize 400x \) -gravity north -geometry +0+48 -compose over -composite "$prof/syslinux/splash.png"
cat > "$prof/syslinux/archiso_sys-linux.cfg" <<'SYS'
LABEL arch
TEXT HELP
Run MonARCH from the USB stick. Nothing on this computer is changed.
ENDTEXT
MENU LABEL Try MonARCH (nothing on this computer is changed)
LINUX /%INSTALL_DIR%/boot/%ARCH%/vmlinuz-linux
INITRD /%INSTALL_DIR%/boot/%ARCH%/initramfs-linux.img
APPEND archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% %KERNEL_PARAMS%

LABEL monarchinstall
TEXT HELP
Opens the installer, which ERASES the drive you pick. Needs UEFI.
ENDTEXT
MENU LABEL Install MonARCH (opens the installer, which ERASES a drive)
LINUX /%INSTALL_DIR%/boot/%ARCH%/vmlinuz-linux
INITRD /%INSTALL_DIR%/boot/%ARCH%/initramfs-linux.img
APPEND archisobasedir=%INSTALL_DIR% archisosearchuuid=%ARCHISO_UUID% %KERNEL_PARAMS% monarch.install=1
SYS
sed -i -e 's/Arch Linux/MonARCH/g' "$prof"/syslinux/*.cfg "$prof"/grub/*.cfg 2>/dev/null || true

date=$(date +%Y.%m.%d)
sed -i \
  -e "s/^iso_name=.*/iso_name=\"monarch\"/" \
  -e "s/^iso_label=.*/iso_label=\"MONARCH_$(date +%Y%m)\"/" \
  -e "s/^iso_publisher=.*/iso_publisher=\"MonARCH <https:\/\/github.com\/Johnnycarriere215\/MonARCH-Modern-Arch-OS>\"/" \
  -e "s/^iso_application=.*/iso_application=\"MonARCH live USB and installer\"/" \
  -e "s/^iso_version=.*/iso_version=\"$date\"/" \
  -e "s/^airootfs_image_tool_options=.*/airootfs_image_tool_options=('-comp' 'zstd' '-Xcompression-level' '15' '-b' '1M' '-wildcards' '-e' 'proc\/*' 'sys\/*' 'dev\/*' 'run\/*' 'tmp\/*')/" \
  "$prof/profiledef.sh"
for f in /usr/local/bin/monarch-welcome /usr/local/bin/monarch-installer /root/customize_airootfs.sh \
         /usr/share/monarch-iso/calamares/scripts/monarch-setup \
         /usr/share/monarch-iso/calamares/scripts/monarch-os-release; do
  sed -i "s|^file_permissions=(|file_permissions=(\n  [\"$f\"]=\"0:0:755\"|" "$prof/profiledef.sh"
done

mkarchiso -v -w "$work" -o "$out" "$prof"
rm -rf "$work"
cd "$out"; iso=$(ls -t monarch-*.iso | head -1)
sha256sum "$iso" > "$iso.sha256"
chown -R "$owner:" "$base"
echo "==> DONE $out/$iso ($(du -h "$iso" | cut -f1))"
