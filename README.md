```
 ███▄ ▄███▓ ▒█████   ███▄    █  ▄▄▄       ██▀███   ▄████▄   ██░ ██
▓██▒▀█▀ ██▒▒██▒  ██▒ ██ ▀█   █ ▒████▄    ▓██ ▒ ██▒▒██▀ ▀█  ▓██░ ██▒
▓██    ▓██░▒██░  ██▒▓██  ▀█ ██▒▒██  ▀█▄  ▓██ ░▄█ ▒▒▓█    ▄ ▒██▀▀██░
 ▒██    ▒██ ▒██   ██░▓██▒  ▐▌██▒░██▄▄▄▄██ ▒██▀▀█▄  ▒▓▓▄ ▄██▒░▓█ ░██
▒██▒   ░██▒░ ████▓▒░▒██░   ▓██░ ▓█   ▓██▒░██▓ ▒██▒▒ ▓███▀ ░░▓█▒░██▓
░ ▒░   ░  ░░ ▒░▒░▒░ ░ ▒░   ▒ ▒  ▒▒   ▓▒█░░ ▒▓ ░▒▓░░ ░▒ ▒  ░ ▒ ░░▒░▒
░  ░      ░  ░ ▒ ▒░ ░ ░░   ░ ▒░  ▒   ▒▒ ░  ░▒ ░ ▒░  ░  ▒    ▒ ░▒░ ░
░      ░   ░ ░ ░ ▒     ░   ░ ░   ░   ▒     ░░   ░ ░         ░  ░░ ░
       ░       ░ ░           ░       ░  ░   ░     ░ ░       ░  ░  ░
                                                  ░
```

# MonARCH

**A Hyprland rice that looks great and doesn't fight you.**

A fast, keyboard-first Linux desktop that doesn't require a terminal to
configure. Built on Arch Linux and Hyprland. Tiling by default, with a real
settings app when you want one.

---

## Status

**MonARCH runs every day on its reference laptop** (HP EliteBook 850 G6, Intel
UHD 620), installed over **CachyOS**. Everything below is what that machine
looks like right now, and a fresh install gets the same thing.

It is still young: it has been installed on one machine. Test it in a VM
([`docs/07-VM-TESTING.md`](docs/07-VM-TESTING.md)) before you trust a laptop to
it. The USB installer (ISO) is brand new and untested on real hardware.

---

## What it is

A curated Arch stack plus a management layer. Not a desktop environment written
from scratch, and not just a theme.

Windows 11 is full of ads and Copilot. Linux Mint is comfortable but rigid
where it matters. [Omarchy](https://github.com/basecamp/omarchy) is fast and
beautiful but deliberately terminal-only.

MonARCH goes for Omarchy's speed and looks, with a real settings GUI, a
first-run wizard, a Windows-like mode for when you want one, and documentation
that generates itself from the configuration instead of drifting away from it.

## The stack

| | |
|---|---|
| Base | CachyOS or Arch Linux, x86_64 |
| Compositor | Hyprland 0.57 (Lua config) |
| Bar | The **MonARCH shell** (`monarch-shell/`): a slim full-width bar with the MonARCH logo, a Control Center (click the logo) to switch bar styles, move widgets and pick themes. Waybar is still there: `bar = "waybar"` |
| Own apps | **MonARCH Code**, **MonARCH Suite** and **Notes** come installed; **SoundCraft** (DAW) and **MonARCH Film** (video editor) are one click away in Menu › Install |
| Launcher | Walker + elephant: `Super + Space`. MonARCH menu: `Super + Alt + Space` |
| Terminal | kitty |
| Files | Nautilus |
| Notifications | Mako |
| Boot | Limine menu in the theme colours + an animated Plymouth splash: the MonARCH logo bleeds |
| Login | greetd running the MonARCH login screen (Quickshell in cage). tuigreet is the fallback |
| Lock | MonARCH lock screen (Quickshell), Hyprlock as fallback. Screensavers after 3 minutes |
| Apps | GTK 3/4, libadwaita and Qt follow the theme; Papirus icons recoloured to match |
| Passwords | GNOME Keyring, unlocked by your login password |
| Filesystem | Btrfs + Snapper, bootable snapshots |
| GUI toolkit | Tauri for MonARCH's own apps. **Never Electron** |

## The ideas it's built on

**One TOML, one desktop.** `schema/keybinds.toml` is the source of truth for
every key; `bindings.conf` is generated from it with a DO-NOT-EDIT header. A
theme is one `colors.toml`, and applying it restyles Hyprland, Hyprlock,
Waybar, Alacritty, Mako, Walker, btop, the editor and VS Code in one command.
No second place to keep in step.

**Adding an app to the theme system is adding one file.** Templates in
`themes/_templates/` declare their own destination and reload command in a
header the renderer strips. No code anywhere names an application.

**Modes are data, not code.** `modes/{tiling,windows,performance}/` are config
fragments layered over the base. No `if mode == "windows"` anywhere — and
windows mode falls back to tiling *with a warning* rather than dropping you
into a session with no title bars and no explanation.

**Every update snapshots first.** `monarch update` takes a Btrfs snapshot
before touching anything and refuses to run if it can't. A bad update is undone
from the boot menu. That's the answer to the one real downside of a rolling
release.

**The CLI is the only thing that writes config.** The settings GUI shells out
to `monarch`; it never edits a file itself. If the two could disagree, the
design would be wrong.

## The CLI

68 commands. Bare `monarch` prints them, grouped, discovered by scanning
`bin/` — nothing hardcoded.

```
monarch theme apply kanagawa        restyle the whole desktop
monarch keys list                   every binding, generated not written
monarch mode set windows            title bars, taskbar, floating
monarch bar modules disable gpu     bar composition
monarch update                      snapshot, pull, upgrade, migrate
monarch snapshot restore 42         roll it back
monarch webapp add "Messages" messages.google.com/web
monarch install chrome              apps that can't be bundled
```

---

## BIOS settings — read before installing

MonARCH will not install unless these are set. On HP laptops press **`F10`** at
the boot splash.

| Setting | Must be | Why |
|---|---|---|
| Secure Boot | **Disabled** | Arch's bootloader is not Microsoft-signed |
| TPM | **Disabled** | Interferes with LUKS setup |
| Virtualization (VT-x) | **Enabled** | Claude Desktop's Cowork needs `/dev/kvm` |
| VT-d / IOMMU | **Enabled** | Required alongside VT-x |

**If the USB won't boot, it is almost always Secure Boot.** Check that first.

> **The installer erases the drive you select.** Confirm which drive before
> continuing, and back up anything you cannot lose. With full-disk encryption
> you get a **recovery key — save it off the machine.** A forgotten password
> without it is permanent, unrecoverable data loss.

## Installing

**Easiest: CachyOS.** Install [CachyOS](https://cachyos.org) with its normal
installer and pick these options: **Limine** boot loader, **Btrfs** file system,
**no desktop** (or any desktop, MonARCH replaces it). Boot into it, connect to
the internet, open a terminal and run:

```bash
curl -fsSL https://raw.githubusercontent.com/Johnnycarriere215/MonARCH-Modern-Arch-OS/main/bootstrap.sh | bash
```

Type your password when it asks (it will ask a few times; never run it with
`sudo`). It takes 15 to 40 minutes, then offers to restart. You come back to:
the animated bloody boot splash, the MonARCH login screen, Hyprland with the
MonARCH shell (bar), the MonARCH theme, a Windows-size cursor, Walker (Super+Space), the
MonARCH menu (Super+Alt+Space, arrow keys, Left goes back; type to search every entry), the lock screen
and screensavers, a password keyring for apps like GitHub Desktop, and no
system beeps. Super+K lists every key.

**Or from the MonARCH USB stick (ISO).** Download the latest stick,
`monarch-2026.12.16-x86_64.iso`, as one file from
[Google Drive](https://drive.google.com/file/d/1bCpE-iq1W8xPf9KA7GGLKkjDXb7bBcX_/view?usp=sharing),
or from the [GitHub release](https://github.com/Johnnycarriere215/MonARCH-Modern-Arch-OS/releases/tag/iso-2026.12.16)
in two parts (GitHub allows 2 GB per file; the release page shows how to join them).
The [**Install Guide (PDF)**](docs/MonARCH-Install-Guide.pdf) walks through every
step with screenshots, from download to first login.
Write it to a USB stick of 4 GB or more (balenaEtcher, Ventoy, or `dd`) and boot it. The boot
menu has two entries:

- **Try MonARCH**: the full desktop runs from the stick. Nothing on the
  computer changes.
- **Install MonARCH**: opens the installer. It **erases the drive you pick**,
  and warns you twice before it opens and once more before it erases.

The installer is point-and-click: language, keyboard, drive, your name and
password, then 10 to 30 minutes of downloading. Restart, and you're at the MonARCH login screen. It needs UEFI and
the internet. Build the ISO yourself with `sudo bash iso/build.sh`.

Plain Arch works too: a fresh install with a **Btrfs root**, UEFI and a user
with sudo, then the same command. Without Limine the boot splash and boot menu
are skipped and everything else still installs.

The installer refuses to run as root and checks Arch / x86_64 / Btrfs / UEFI
first, naming whichever one failed. Each step can be re-run safely; a failed
cosmetic step is a warning, never a broken system. Snapper takes snapshots, so
`monarch snapshot` can roll back.

| Guide | |
|---|---|
| [`docs/09-ARCH-INSTALL.md`](docs/09-ARCH-INSTALL.md) | Base Arch, step by step. No prior knowledge assumed |
| [`docs/07-VM-TESTING.md`](docs/07-VM-TESTING.md) | Test it in a VM — **do this first** |
| [`docs/08-USB-INSTALL.md`](docs/08-USB-INSTALL.md) | Daily-drive it from an external drive, internal disk untouched |
| [`docs/10-DUAL-BOOT.md`](docs/10-DUAL-BOOT.md) | Install beside Linux Mint on the internal drive, choose at boot |

## First keys

| Key | Does |
|---|---|
| `Super + Space` | Launcher. Type three letters, Enter. Delete on an app uninstalls it (asks first) |
| `Super + Alt + Space` | MonARCH menu. Arrow keys: Right/Enter opens, **Left goes back**, Esc closes |
| `Super + K` | Search every keybinding |
| `Super + /` | Show every keybinding |
| `Super + Return` | Terminal (kitty) |
| `Super + E` | Files (Nautilus) |
| `Super + Shift + Return` | Browser: Google Chrome. Not bundled: `monarch install chrome` |
| `Super + W` | Close window |
| `Super + Escape` | Lock the screen |
| `Super + Ctrl + S` | Screensaver now |
| `Super + Alt + A` | Volume pop-up: arrows change it, M mutes |
| `Super + Shift + S` | Snip: region, window or full screen |
| `Super + Ctrl + Shift + Space` | Theme switcher |
| `` Super + ` `` | Dropdown terminal |

All 104 bindings live in `schema/keybinds.toml`; `monarch keys list` prints
them. The default apps (terminal, browser, files, editor) are the four lines
at the top of that file.

## What you get

- **Bloody boot.** The pixel MonARCH logo bleeds on the boot splash, the login
  screen and the lock screen; drops fall and a tide rises.
- **Screensavers**: bleed, blood rain, and terminal text effects, random by
  default. Pick one or turn them off in MonARCH menu > Screensaver.
- **11 themes**: monarch (default), monarch-ash (semi-light), abyss,
  nightshade, carbon, sovereign, kanagawa, vantablack, harbor, harbor-dark,
  harbor-light. Each remembers the wallpaper you last used with it. One
  command restyles Hyprland, the bar, terminal, launcher, lock screen,
  notifications, GTK/Qt apps and the folder icons, light or dark.
- **Windows-size cursor** (Windows-10 style, 32 px), 12-hour clock.
- **Tray "stop" menu** for apps running in the background.
- **Quiet**: no event sounds, no PC-speaker beep, no web search when you
  mistype in the launcher.
- **Keyring**: apps that save sign-ins (GitHub Desktop, browsers) just work.
- **monarch-fetch**: a fastfetch that fits tiled terminals.

## Modes

| Mode | For |
|---|---|
| **Tiling** | Windows arrange themselves. Fastest once learned |
| **Windows** | Floating, title bars, close buttons, taskbar. Familiar |
| **Performance** | Effects off, bar polls slower. Battery, or a heavy build |

`monarch mode set <name>`, or `monarch mode session <name>` for one session
without changing the default.

## Where the build is

| Phase | | |
|---|---|---|
| 1 | A bootable desktop | **done**, daily-driven |
| 2 | Themes, keys, bar, modes, updates, installers | **done**; the "break an update, roll it back" drill is still to do |
| 2b | The look: boot, login, lock, screensavers, Rise bar, keyboard menu | **done** (rounds 4-11, see [`docs/12-CHANGES.md`](docs/12-CHANGES.md)) |
| 3 | Settings GUI, first-run wizard | not started |
| 4 | The ISO | graphical installer (`iso/`), full install tested in a VM, untested on hardware |

`PROGRESS.md` is the real answer — updated every session, with per-task notes
on every decision and why it was made.

Phase 3 is deliberately gated on **a week of daily use**. What annoys you that
week should shape the GUI, rather than the GUI being guessed at first.

## Hardware

Developed against an HP EliteBook 850 G6 — i7-8665U, 32GB, **Intel UHD 620
only**, 1080p. No NVIDIA and no hybrid graphics anywhere in the assumptions.
Other hardware is untested. NVIDIA is not supported yet.

## Docs

| | |
|---|---|
| [`MONARCH.md`](MONARCH.md) | Golden rules, locked decisions, session protocol |
| [`PROGRESS.md`](PROGRESS.md) | Build state. Read every session, updated every session |
| [`HANDOFF.md`](HANDOFF.md) | Cold-start pointers |
| [`docs/00-BRIEF.md`](docs/00-BRIEF.md) | What MonARCH is and why |
| [`docs/01-DECISIONS.md`](docs/01-DECISIONS.md) | Every design decision, with rationale |
| [`docs/02-HARDWARE.md`](docs/02-HARDWARE.md) | Target hardware, known risks, validation |
| [`docs/03-ROADMAP.md`](docs/03-ROADMAP.md) | Phases and acceptance criteria |
| [`docs/04-TASKS.md`](docs/04-TASKS.md) | Build tasks |
| [`docs/05-CHECKLIST.md`](docs/05-CHECKLIST.md) | Human-only actions |
| [`docs/06-RELEASE.md`](docs/06-RELEASE.md) | ISO and release process |
| [`docs/12-CHANGES.md`](docs/12-CHANGES.md) | **Everything changed on the reference machine, and how to undo each part** |
| [`docs/MonARCH-Install-Guide.pdf`](docs/MonARCH-Install-Guide.pdf) | **Install guide** for the USB stick: download, BIOS, installer, first login, with screenshots |
| [`docs/MonARCH-install-card.pdf`](docs/MonARCH-install-card.pdf) | **Two-page printable card** — BIOS, archinstall answers, first keys, what to do when it breaks |

## Credit where it's due

Built on **Arch Linux**, **CachyOS** and **Hyprland**, with a bar built from the **Shibumi** suite by
[HANCORE-linux](https://github.com/HANCORE-linux) (MIT) on a trimmed copy of the
Omarchy shell (MIT), and **inspired by
[Omarchy](https://github.com/basecamp/omarchy)** by DHH and 37signals — which
showed this kind of desktop could be beautiful as well as fast.

MonARCH is an independent project, **not a fork**, and is **not affiliated with
or endorsed by** Omarchy, Basecamp, 37signals, or DHH. Please don't send them
MonARCH bugs. See [ATTRIBUTION.md](ATTRIBUTION.md).

Wallpapers are never committed without a recorded licence, and nothing
non-redistributable — Chrome, Spotify — is ever bundled; those ship as
installers that fetch on your machine.

MIT licensed.
