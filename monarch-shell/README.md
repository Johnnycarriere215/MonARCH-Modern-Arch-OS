# MonARCH shell

The bar, Control Center and panels of MonARCH. `monarch-bar-start` runs it at
login (`bar = "shell"` in `~/.config/monarch/settings.toml`, the default);
`monarch-shell` starts, stops and sets it up.

```
monarch-shell setup            stage the plugins for this user (the installer does this)
monarch-shell restart          reload it
monarch-shell control-center   open the Control Center (bars, widgets, logo, health)
monarch-shell toggle-bar       hide / show the bar
```

Click the MonARCH wordmark on the bar to open the Control Center. From there:
switch between the **V1** split bar and the **V2** bar (full, fit, dock or
notch), move widgets, change icons, the logo and the workspace markers, and
pick themes and wallpapers.

## What is in here

| Folder | What it is |
| --- | --- |
| `shell/` | The Quickshell host: panels (audio, Bluetooth, network, power, clock, weather, monitor), services (battery, media, night light). |
| `plugins/` | The bar suite: 24 plugins (`hancore.shibumi.*`), the bar itself, Control Center, widgets and pickers. |
| `bin/` | Helper commands the host and plugins call. Most are thin MonARCH stand-ins (`omarchy-menu` opens `monarch-menu`, `omarchy-system-lock` runs `monarch-lock`, and so on). |
| `config/omarchy/shell.json` | The default layout a new user gets. |
| `default/` | Translations and the (empty) shortcut list. |

The forked code still calls its own pieces by their original internal names
(`OMARCHY_PATH`, `omarchy-*` helpers, `hancore.shibumi.*` plugin ids, and the
config in `~/.config/omarchy/`). Those names are plumbing only; everything the
user sees says MonARCH.

## Changes from upstream

- Only what MonARCH uses is kept. Removed from the host: the dock, launcher
  menu, notifications, lock screen, OSD, clipboard, emoji picker, polkit agent,
  reminders, idle and remote-session services, and the Dropbox, Tailscale,
  speed-test and Wi-Fi QR panels (MonARCH has its own for each).
- The V2 full bar is the default, sized like a regular MonARCH bar.
- The launcher wordmark is the MonARCH logo.
- The stock-bar choice is gone from the Control Center; only MonARCH's bars are offered.
- Health reports the shell as part of MonARCH (it updates with `monarch update`),
  so it does not look for upstream releases.

## Credits

- Host: forked from the Omarchy shell (Omarchy v4.5.0), MIT, see `shell/LICENSE.omarchy`.
- Bar suite: forked from Shibumi by HANCORE, MIT, see `plugins/LICENSE.shibumi`.
