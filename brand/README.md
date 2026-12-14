# brand

MonARCH's identity. Swappable without touching code — nothing here is
referenced by anything except by path.

## `monarch.ascii`

The wordmark, in the "bloody" figlet style. Used by the installer banner, the
greetd login screen and `monarch --version`.

**It contains block-drawing and shade characters** (`█ ▓ ▒ ░ ▄ ▀`), so it needs
a font with full box-drawing coverage. JetBrainsMono Nerd Font — MonARCH's
terminal font — has it. In a font that does not, it degrades to a rectangle of
tofu rather than to something merely ugly, which is why the installer checks
before printing it.

Regenerate with:

```bash
figlet -f bloody MonARCH
```

Do not hand-edit it. The shading only lines up at this exact width, and a
one-character slip is invisible in a diff and obvious on screen.

## What else belongs here

| File | Used by | Status |
|---|---|---|
| `monarch.ascii` | installer banner, `/etc/issue`, greetd greeting, `monarch version --logo`, fastfetch | done |
| `icon.svg` | `.desktop` entries, the GUI's window icon, README | done — geometry only, no font |
| `plymouth/` | boot splash, before greetd | Phase 4 |
| `greetd/` | a graphical login theme, if tuigreet is replaced | Phase 4 |
| `limine/` | boot menu background and title | Phase 4 — see below |

## Where the brand actually appears

Every surface, where it is set, and whether it is done. This table is the
answer to "is it all branded" — if a row says no, it is not.

| Surface | What you see | Set in | Status |
|---|---|---|---|
| Installer banner | the wordmark, then the install summary | `install/50-finish.sh` | done |
| Login screen (greetd + tuigreet) | `MonARCH — A Hyprland rice that looks great and doesn't fight you.` above the login box | `install/40-services.sh` `stage_40_greetd` | done, one line by necessity |
| Login screen, full art | the whole wordmark | **no** — tuigreet clips multi-line greetings. Art lives on the TTYs instead | by design |
| TTY / console login | full wordmark above `login:` | `install/45-branding.sh` `stage_45_issue` | done |
| TTY when greetd has failed | same as above | same | done — the surface that appears when things are broken |
| Lock screen | `MonARCH` wordmark in the theme accent, tagline, themed password field | `config/hypr/hyprlock.conf` | done |
| Desktop / wallpaper | themed backgrounds, generated from each palette | `brand/wallpapers/generate.py` | done |
| Bar | themed, but no wordmark — a bar is not a masthead | `config/waybar/` | deliberate |
| `fastfetch` | the wordmark beside the system report | `install/45-branding.sh` `stage_45_fastfetch` | done |
| `monarch version --logo` | the wordmark | `bin/monarch-version` | done |
| `/etc/os-release` | `PRETTY_NAME="MonARCH <version>"`, `ID=monarch`, `ID_LIKE=arch` | `install/45-branding.sh` `stage_45_os_release` | done |
| Boot menu (Limine) | still reads whatever the base install wrote | **nothing writes it** | **not done** |
| Boot splash (Plymouth) | nothing; the kernel prints scroll | **nothing ships one** | **not done** |

### The two that are missing, and why they are still missing

**Limine** and **Plymouth** are both Phase 4 (`docs/03-ROADMAP.md`, `docs/04-TASKS.md`),
and they are missing for the same reason: both are edited on a machine that
must boot afterwards, and neither has ever been tested on one.

* **Limine** — the boot menu config differs by distro and by install: Arch's
  `limine` package, CachyOS's `limine-entry-tool`, and a hand-written
  `/boot/limine.conf` are three different files with three different owners.
  A wrong key in that file is not a broken theme, it is a machine that does not
  start, with no shell to fix it from. It needs a VM with a snapshot before it
  gets written.
* **Plymouth** — needs a `plymouth` hook in `mkinitcpio.conf` and a rebuilt
  initramfs. A bad theme or a missing hook is a black screen before the login
  screen, again with no shell.

The shape both should take when they are built: a `brand/limine/` and a
`brand/plymouth/` holding the assets, one stage each, both gated on "is this the
bootloader/initramfs we expect" and both skipping with a `warn:` rather than
writing something unrecognised. Not a `sed` into a file owned by the distro.

## Licence

The wordmark is MonARCH's own. figlet fonts are not copyrightable as output;
the `bloody` font itself is distributed with figlet under its own terms and is
not vendored here — only its output.
