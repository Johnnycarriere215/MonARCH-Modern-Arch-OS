# Attribution

## Inspiration

MonARCH was inspired by **[Omarchy](https://github.com/basecamp/omarchy)** by David Heinemeier Hansson and 37signals.

Omarchy demonstrated that an Arch + Hyprland desktop could be genuinely beautiful and fast, and several of its ideas shaped MonARCH's design — particularly the `colors.toml` theme schema that restyles every application at once, the timestamped migration pattern for upgrading existing installs, and the discipline of snapshotting before every system update.

**MonARCH is not a fork of Omarchy.** It is an independent project built directly on Arch Linux, with its own configuration, package manifests, CLI, and installer. Where any file has been copied substantially verbatim from Omarchy, that file retains its original MIT copyright notice.

**MonARCH is not affiliated with, endorsed by, or supported by Omarchy, Basecamp, 37signals, or DHH.** Please do not report MonARCH issues to the Omarchy project — they are ours.

## Built on

MonARCH configures and packages these projects. It does not modify them.

| Project | License |
|---|---|
| [Arch Linux](https://archlinux.org) | Various |
| [Hyprland](https://hypr.land) | BSD 3-Clause |
| [Waybar](https://github.com/Alexays/Waybar) | MIT |
| [Walker](https://github.com/abenz1267/walker) | MIT |
| [Mako](https://github.com/emersion/mako) | MIT |
| [Alacritty](https://alacritty.org) | Apache-2.0 |
| [Starship](https://starship.rs) | ISC |
| [greetd](https://sr.ht/~kennylevinsen/greetd/) | GPL-3.0 |
| [Snapper](http://snapper.io) | GPL-2.0 |
| [Limine](https://github.com/limine-bootloader/limine) | BSD 2-Clause |
| [Tauri](https://tauri.app) | MIT / Apache-2.0 |
| [Quickshell](https://github.com/quickshell-mirror/quickshell) (login, lock, screensavers, volume pop-up) | LGPL-3.0 |
| [elephant](https://github.com/abenz1267/elephant) (Walker's data service) | GPL |
| [kitty](https://github.com/kovidgoyal/kitty) | GPL-3.0 |
| [cage](https://github.com/cage-kiosk/cage) | MIT |
| [Plymouth](https://www.freedesktop.org/wiki/Software/Plymouth/) | GPL-2.0 |
| [Nautilus](https://apps.gnome.org/Nautilus/) | GPL-3.0 |
| [GNOME Keyring](https://gitlab.gnome.org/GNOME/gnome-keyring) | GPL-2.0 / LGPL-2.1 |
| [adw-gtk3](https://github.com/lassekongo83/adw-gtk3) | LGPL-2.1 |
| [Papirus icons](https://github.com/PapirusDevelopmentTeam/papirus-icon-theme) | GPL-3.0 |
| [TerminalTextEffects](https://github.com/ChrisBuilds/terminaltexteffects) (text screensaver) | MIT |
| Windows-10 cursor (AUR `windows-10-cursor`) | as packaged; installed from the AUR, not shipped here |

**One exception to "does not modify them":** the
[Rise bar](https://github.com/HANCORE-linux/quickshell-dots) by HANCORE-linux
(MIT) is downloaded by its own installer, and `bin/monarch-rise-brand` then
edits the installed copy in `~/.config/quickshell/bar` (MonARCH logo, theme
colours, tray width, a no-op workspace probe). Nothing of Rise is stored in
this repository. The Harbor themes and their wallpapers are converted from
HANCORE-linux's Omarchy themes (MIT, licence in each theme folder).

Full license texts ship with their respective packages.

## MonARCH

MonARCH itself is MIT licensed. See `LICENSE`.

The scenic wallpapers (moon, aurora, dust, dunes, minimal, mist, wings,
contour, petals) are drawn by `brand/wallpapers/scenes.py` from each theme's
colours, so they are MonARCH's own and MIT as well.
