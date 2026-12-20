#!/usr/bin/env bash
# Runs once inside the live image while it is built (mkarchiso, after the
# packages are in). Sets up the "monarch" live user exactly the way a real
# MonARCH install is set up, then the installer's MonARCH look.
set -euo pipefail
src=/usr/share/monarch-iso
log=/var/log/monarch-live-build.log
# MonARCH came in as a tar archive to keep its permissions
for t in source; do
  [[ -f $src/$t.tar ]] && { rm -rf "${src:?}/$t"; tar -C "$src" -xf "$src/$t.tar"; rm -f "$src/$t.tar"; chown -R 0:0 "$src/$t"; }
done

# ---- live user: no password, sudo without one (it's a USB stick) ----------
id monarch &>/dev/null || useradd -m -G wheel,video,audio,input,network,storage,rfkill,lp -s /bin/bash monarch
passwd -d monarch
install -m 0440 /dev/stdin /etc/sudoers.d/zz-monarch-live <<<'monarch ALL=(ALL) NOPASSWD: ALL'
H=/home/monarch
install -d -o monarch -g monarch "$H/.local" "$H/.local/share"
rm -rf "$H/.local/share/monarch"
cp -a "$src/source" "$H/.local/share/monarch"
chown -R monarch:monarch "$H"

# ---- MonARCH, the real installer, as the live user ------------------------
# Everything is installed already (packages.x86_64), so this is config only.
# pacman still checks the signed package lists, so it needs a keyring for the
# run. It is thrown away afterwards: the stick makes a fresh one at every boot
# (pacman-init.service), so no two sticks share keys.
pacman-key --init >/dev/null
pacman-key --populate archlinux cachyos >/dev/null
trap 'rm -rf /etc/pacman.d/gnupg' EXIT
runuser -u monarch -- env HOME="$H" USER=monarch LOGNAME=monarch \
  MONARCH_LIVE=1 MONARCH_SKIP_UPGRADE=1 MONARCH_NO_REBOOT_PROMPT=1 MONARCH_LOG="$log" \
  bash "$H/.local/share/monarch/bootstrap.sh" </dev/null

# ---- log straight in, then the welcome window -----------------------------
session=Hyprland; command -v start-hyprland >/dev/null && session=start-hyprland
cat > /etc/greetd/config.toml <<TOML
# MonARCH live USB: logs the live user straight in.
[terminal]
vt = 1

[initial_session]
command = "$session"
user = "monarch"

[default_session]
command = "tuigreet --greeting \"MonARCH live USB. User: monarch, no password.\" --time --asterisks --cmd $session"
user = "greeter"
TOML
grep -q monarch-welcome "$H/.config/hypr/autostart-user.conf" 2>/dev/null \
  || printf '\n# live USB only\nexec-once = monarch-welcome\n' >> "$H/.config/hypr/autostart-user.conf"
# No screen lock or sleep on a stick with no password.
install -d -o monarch -g monarch "$H/.config/hypr"
printf '# live USB: never lock or sleep\ngeneral {\n  lock_cmd = true\n}\n' > "$H/.config/hypr/hypridle.conf"
chown -R monarch:monarch "$H"
systemctl enable greetd NetworkManager
systemctl set-default graphical.target

# ---- the name on everything -----------------------------------------------
"$src/calamares/scripts/monarch-os-release"

# ---- the installer: CachyOS's online install, MonARCH's look ---------------
c=$src/calamares
install -m 0644 "$c/settings.conf" /usr/share/calamares/settings.conf
cp -a "$c/modules/." /etc/calamares/modules/
rm -rf /usr/share/calamares/branding/monarch
cp -a /usr/share/calamares/branding/cachyos /usr/share/calamares/branding/monarch
rm -f /usr/share/calamares/branding/monarch/slide*.png
cp -a "$c/branding/monarch/." /usr/share/calamares/branding/monarch/
m=/etc/calamares/modules
# every CachyOS name the installer shows
sed -i 's/CachyOS/MonARCH/g' "$m"/*.conf /etc/calamares/scripts/*
# MonARCH lives on Btrfs with snapshots. The Limine block (the only boot menu
# offered) allows Btrfs alone. Two things this installer build trips over:
#  - a top-level list of just one filesystem crashes the Partitions page
#    (it clears a drop-down it never made), so the top level keeps two
#  - picking "erase" for the user crashes it while it scans the disks, so the
#    user clicks "Erase disk" themselves, as on CachyOS's own stick
sed -i -E -e 's/^availableFileSystemTypes:.*/availableFileSystemTypes:  ["btrfs","ext4"]/' \
          -e 's/^([[:space:]]+)availableFileSystemTypes:.*/\1availableFileSystemTypes:  ["btrfs"]/' \
          -e 's/^([[:space:]]*)defaultFileSystemType:.*/\1defaultFileSystemType:  "btrfs"/' "$m/partition.conf"
# The keyring step downloads the newest keyrings, which can take longer than
# Calamares's default 30 seconds on a slow mirror: give it ten minutes.
sed -i '/create-pacman-keyring"/a\   timeout: 600' "$m/shellprocess_initialize_pacman.conf"
# firmware boot entry and boot-menu splash: MonARCH's
sed -i -e 's/^efiBootloaderId:.*/efiBootloaderId: "monarch"/' \
       -e "s|^limineSplashLogo:.*|limineSplashLogo: \"$src/limine-splash.png\"|" "$m/bootloader.conf"
# files copied into the new system: not the CachyOS-ISO-only helper; the
# boot-menu wallpaper the bootloader step looks for
sed -i -e '\#/usr/local/bin/remove-nvidia#d' "$m/pacstrap.conf"
sed -i "s|^postInstallFiles:|postInstallFiles:\n  - \"$src/limine-splash.png\"|" "$m/pacstrap.conf"
echo "customize: done"
