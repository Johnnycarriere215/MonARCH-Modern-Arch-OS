# 12 — What changed after the first boot (rounds 2-13)

MonARCH's Phase 1/2 design (Waybar, Alacritty, Hyprlock, tuigreet) was the
plan. This page is what the system actually became once it ran every day on
the reference laptop (December 2026), and how to undo each part.

A fresh install gets all of it through `install/47-rice.sh`. A machine that
was installed earlier gets it from the migrations named below (`monarch
update` runs them).

**Rolling back everything at once:** every round took a Snapper snapshot
first. Reboot, open **Snapshots** in the Limine menu and pick the one from
before the change, or `monarch snapshot restore <number>`.

---

## Round 24: server mode, local AI, Link, dashboard

See [13-SERVER-MODE.md](13-SERVER-MODE.md). Migration `1797213900.sh`.

## Stack changes

| Was | Now | Why |
|---|---|---|
| Waybar | **Rise** bar (Quickshell, V2) with the MonARCH logo. `bar = "waybar"` in `~/.config/monarch/settings.toml` brings Waybar back | Better looking, theme-aware, tray menu |
| Alacritty | **kitty** | Fullscreen start, images, used by the text screensaver |
| Dolphin | **Nautilus** | GTK, follows the theme |
| tuigreet | **MonARCH login screen** (Quickshell in cage under greetd). tuigreet stays as the fallback | The look |
| Hyprlock | **MonARCH lock screen** (Quickshell). Hyprlock, restyled to match, takes over if it ever fails | The look, with a safety net |
| theme `midnight` | theme **`monarch`** (obsidian, crimson, gold) | The look |
| Hyprland config | Hyprland **0.57 Lua** config; the old `.conf` files are translated by `config/hypr/monarch-compat.lua` | Hyprland 0.57 dropped the old format |

## The look

| Change | Files | Undo |
|---|---|---|
| **Boot splash**: the pixel MonARCH logo fades in and bleeds: pixel streams run out of the letters, square drops swell and fall, a heartbeat glow, crimson progress line and password box | `brand/plymouth/` (`bloody.py` draws it, `monarch.script` runs it), `bin/monarch-brand-boot` | `monarch-brand-boot --revert` |
| **Boot menu** (Limine): obsidian, crimson palette, bled-out logo | `brand/limine/`, `bin/monarch-brand-boot` | `monarch-brand-boot --revert` |
| **Login screen**: the same bleeding logo, crimson smoke, embers, glass card, shake on a wrong password. Falls back to tuigreet by itself within 20 s if it fails | `brand/greeter/`, `brand/common/BloodLogo.qml`, `bin/monarch-brand-login` | `monarch-brand-login --text` (tuigreet) or `--revert` |
| **Lock screen** (Super+Escape and on idle): bleeding logo over a blurred, stained desktop, 12-hour clock, battery, Caps Lock warning | `brand/lock/`, `bin/monarch-lock` (`--preview` shows it in a window) | set the `lock` bind's action back to `hyprlock` |
| **Screensavers** after 3 minutes idle: `bleed` (the logo over a rising tide), `rain` (crimson glyph rain that burns the logo in), `tte` (terminal text effects). Super+Ctrl+S starts one; MonARCH menu > Screensaver picks one or turns idle start off | `brand/screensaver/`, `bin/monarch-screensaver`, `config/hypr/hypridle.conf` | MonARCH menu > Screensaver > Don't start it when idle |
| **Themes**: monarch, ember, sakura, glacier, moss added (5 wallpapers each); kanagawa's accent is its own red | `themes/` | `monarch theme apply <other>` |
| **Apps follow the theme**: GTK 3/4 and libadwaita colours, light/dark, Qt; folder icons recoloured (Papirus) | `themes/_templates/gtk3.css`, `gtk4.css`, `bin/monarch-gtk-sync`, `bin/monarch-icons` | `monarch-icons --off`; restore `~/.config/gtk-*/gtk.css.before-monarch` |
| **Cursor**: Windows-10 style at Windows size (32 px; rebuilt in 24-64 px as `Windows-10-Big`) | `brand/cursor/build.sh` | set the cursor theme back to `Adwaita`, size 24 |
| **Bar**: MonARCH logo in Delta Corps Priest pixel font, clock centred and 12-hour, bar colour follows the theme, volume/brightness widgets off (the pop-ups stay), tray button that lists and stops background apps | `bin/monarch-rise-brand`, `bin/monarch-running` | `monarch-rise-brand --revert` |
| **monarch-fetch**: fastfetch that fits tiled terminals (logo beside, on top, smaller, or hidden by width) | `bin/monarch-fetch` | use `fastfetch` |

## Keyboard and launcher

| Change | Files |
|---|---|
| **MonARCH menu by keyboard** (Super+Alt+Space): Up/Down move, Right/Enter open, **Left goes back**, Enter runs, Esc closes. Built on Walker's own nested menus; the bash menu (`bin/monarch-menu`) stays the single source of its items. `MONARCH_MENU_CLASSIC=1 monarch-menu` gives the old one-level menu | `config/elephant/menus/monarch-menu*.lua`, `config/walker/config.toml` |
| **Launcher**: Delete on an app asks "Are you sure?" and uninstalls it (MonARCH's own packages are refused); typos never web-search (`@` still does) | `bin/monarch-app`, `config/elephant/menus/monarch-apps.lua`, `brand/app-remove/` |
| **Super+K** searches every keybinding, including in-app keys; Super+/ shows them | `bin/monarch-keys-show` |
| **Super+Alt+A** volume pop-up: arrows ±5 %, Shift ±1 %, M mute, 0-9 set, Tab speakers/mic | `brand/volume/`, `bin/monarch-volume` |
| **Caps Lock** on, off or as a second Escape: MonARCH menu > Setup > Caps Lock, or `monarch-capslock off` | `bin/monarch-capslock`, `~/.config/hypr/keyboard.conf` |
| **Super+Shift+S** MonARCH Snip: region, window or full screen, timer, edit in satty | `bin/monarch-snip`, `brand/snip/` |
| Toggles: keep awake, screen recording, colour picker, Do Not Disturb, power profile, OCR, emoji picker, file search, Alt+Tab window switcher | `bin/monarch-toggle`, `schema/keybinds.toml` |
| Low-battery warnings at 20 %, 10 %, 5 % | `bin/monarch-battery-watch`, `config/systemd/user/monarch-battery.*` |

All 104 bindings: `schema/keybinds.toml`, or `monarch keys list`.

## Fixes worth knowing

| Problem | Cause | Fix |
|---|---|---|
| GitHub Desktop: **"The name is not activatable"** when signing in | It stores its token in the system keyring (D-Bus `org.freedesktop.secrets`) and nothing provided one | GNOME Keyring, unlocked by the login password through `pam_gnome_keyring` in `/etc/pam.d/greetd` (backup: `greetd.before-monarch-keyring`). Log out and in once after installing |
| Restarting the launcher closed every app opened from it | Apps started from Walker ran inside elephant's service, and systemd stops the whole group | `config/systemd/user/elephant.service.d/monarch.conf` (`KillMode=process`); `monarch-app` starts each app in its own scope |
| System beeps and event sounds | PC-speaker driver loaded; GTK/GNOME sounds on | `/etc/modprobe.d/monarch-nobeep.conf`, silent sound theme `monarch-silent`, all sound switches off (kept off by `monarch-gtk-sync`) |
| No bar / blurry apps after the first boot | `~/.local/bin` and Wayland variables missing from the session | `config/hypr/hyprland.lua` sets PATH and the session environment |
| Black wallpaper at login | hyprpaper 0.8 changed its config format | `bin/monarch-background-set` writes the new block format |
| **Closing the lid did nothing; battery drained** | Sleep had been switched off by hand (`systemctl mask sleep.target suspend.target …`) during the original setup | Unmasked; lid = sleep (deep/S3), docked = stay on. Fresh installs never had the mask. If yours does: `sudo systemctl unmask sleep.target suspend.target` |
| Screen never turned off when idle; wake command failed | `hyprctl dispatch dpms on/off` is old syntax that Hyprland 0.57 rejects | `hyprctl dispatch 'hl.dsp.dpms({ action = "on" })'` in `config/hypr/hypridle.conf` |
| "You are using 1 deprecated config option" banner at every login | The dropdown terminal used the `on-created-empty` workspace rule, deprecated in Hyprland 0.57 | A Lua `workspace.created` handler in `config/hypr/hyprland.lua` starts it instead |
| Wallpaper picker showed the previous theme's wallpapers after a theme switch | The picker's folder link was repointed only at the end of the ~4 s switch, and the picker cached the old list | `monarch-theme-apply` repoints it first and clears the cache; Rise re-scans when the theme changes (`monarch-rise-brand`) |
| Night light removed | Not wanted: the Trigger menu entry, `monarch-toggle nightlight`, Super+Ctrl+N and the `hyprsunset` package are gone | `sudo pacman -S hyprsunset`, then `hyprsunset -t 4000` |
| **Opening the lid showed a black screen for a while; battery drained while closed** | logind waits only 5 s for the lock screen before sleeping, and the lock could take longer, so the laptop slept unlocked. USB, Thunderbolt and the network card could wake it in a bag | `monarch-sleep-setup` (installer stage 47, migration `1797204900`): 10 s wait for the lock, deep sleep, only the lid and power button wake it. `monarch-sleep-log` shows battery used per sleep and what woke it. Undo: delete `/etc/systemd/logind.conf.d/monarch-lid.conf` and `/etc/udev/rules.d/90-monarch-wakeup.rules` |
| **The screen never locked by itself** (lid, 10-minute idle lock) | `monarch-lock` checked for a lock screen already running with `pgrep \| while`; under `pipefail`, finding none failed the pipe and read as "already running", so it quit | a plain loop; the lid now locks in ~1 s, then sleeps. Each step is logged to `~/.local/state/monarch/lock.log` |
| Lid slept unlocked after the idle manager was restarted | `setsid hypridle` from the menu, toggle or a migration ran outside the login session, so "lock this session" locked nothing | hypridle is started through Hyprland (`hl.dsp.exec_cmd`) |
| Boot menu snapshots were just a number and a date; snapshots were named after raw commands ("pacman -S --needed --noconfirm steam", or a list of packages) | snap-pac's defaults | `monarch-snapshot-setup` (stage 47, migration `1797205900`): a pacman hook renames them "Before: Install steam" / "After: Install steam" / "Before: System update", and the Limine menu shows date │ name |
| Nautilus file search never worked | greetd does not set `XDG_SESSION_CLASS`; the indexer (localsearch) only starts when it is `user` | `config/hypr/hyprland.lua` sets it |
| Bar / OSD restarted from the menu lived inside the launcher's service | `setsid` keeps the caller's cgroup | `monarch-spawn` gives each its own scope |
| Audio had no realtime priority | `rtkit` was not installed | added to `packages/base.packages` |
| `monarch-doctor` said 3 monitors and printed a log line as the Waybar version | counted every "name" key; took the first output line | `jq length`; the version line |
| No menu entry for the window style | Tiling / windows / performance were only on Super+Shift+D or `monarch mode set` | MonARCH menu → Setup → **Window style** |
| Idle lock used the old lock | hypridle kept its old config until restarted | migrations restart it |

## Speed, zoom, games (round 13)

| What | How | Undo / turn off |
|---|---|---|
| Launcher opens faster | `Super+Space` runs `monarch-launcher`, one D-Bus call to the Walker already running (~120 ms, was 200-340 ms) | set the launcher bind back to `walker` in `schema/keybinds.toml`, `monarch-keys-apply` |
| Search is instant | `config/elephant/menus/monarch-apps.lua` caches the app list and rebuilds it only when an applications folder changes (~1 ms per letter, was 150-350 ms) | `Cache = false` in that file |
| List wraps around | `selection_wrap = true` in `config/walker/config.toml`: Up at the top goes to the bottom (launcher and MonARCH menu) | remove the line |
| Screen zoom | MonARCH menu → Setup → **Screen zoom** (100-200 %), or `monarch-zoom 150`. Changes the monitor scale, so Chrome and every app follow. Asks Keep/Undo and undoes itself after 15 s | pick 125 % (the default) |
| Performance mode | MonARCH menu → Trigger → **Performance mode on**. Hyprland blur, shadows, animations and rounding off, slim Waybar, and the Rise bar reads stats every 10 s instead of 2 and stops its GPU and temperature helpers (about half the bar's CPU) unless their panel is open. Only things that cost real CPU/GPU | same entry: **Performance mode off** goes back to the mode you were in |
| Move or remove bar widgets | MonARCH menu → Setup → **Bar widgets**: Rise's panel, click a widget to turn it on/off, **Edit slots** then drag widgets to move them, Esc when done | **Default layout** in the same panel |
| Games keep running on another workspace | Hyprland keeps a fullscreen game on its workspace; switch away with `Super+1-9` and back | — |
| Game sound mutes when you leave it | `monarch-gamemute` (started at login) mutes a game's sound streams while none of its windows is on a shown workspace, and unmutes on return. Games = `steam_app_*`, `gamescope`, or a regex in `games = "..."` in `~/.config/monarch/settings.toml`. It never unmutes something you muted yourself | `monarch-gamemute --off`, and remove its line from `config/hypr/autostart.conf` |
| Semi-light theme | **monarch-ash**: warm ash grey (not white), MonARCH crimson and gold darkened to stay readable (all text 4.5:1 or better). Six wallpapers drawn for it: misty hills, a monarch butterfly, drifting petals, dunes, topographic lines, minimal. MonARCH menu → Style → Theme, or `monarch theme apply monarch-ash` | `monarch theme apply monarch` |

## USB stick (round 16)

| What | Where | Undo |
|---|---|---|
| Bootable MonARCH USB stick | `iso/build.sh` builds `~/MonARCH-iso/out/monarch-<date>-x86_64.iso` (`sudo bash iso/build.sh`). Write it to a stick with any image writer | — |
| Two boot entries | **Try MonARCH** runs it from the stick and changes nothing on the computer. **Install MonARCH** goes to two warnings ("Installing erases a drive", "Last check"), then the installer. The installer asks once more before it erases anything | — |
| Point-and-click installer | Language, keyboard, drive (Erase disk, Btrfs only), user, then it installs MonARCH with snapshots and the MonARCH boot menu. Needs UEFI and internet | — |
| Fixes found by the stick | stage 45 failed on fresh systems (no old os-release backup); snapper in the installer talked to the USB's snapshot service instead of the new system's; the screensaver package came from a repo fresh systems don't have (now from the AUR); the login screen showed the USB's computer name; the boot menu lost its artwork on screens narrower than ~1400 px (margin 380 → 180, run `monarch-brand-boot` to apply) | — |

## MonARCH shell, own apps, menu search (round 17)

| Change | Files | Undo |
|---|---|---|
| **New bar: the MonARCH shell.** A standalone fork of the Shibumi bar suite on a trimmed Omarchy shell host (both MIT), rebranded: V2 full bar by default (slim, laptop-sized), MonARCH wordmark, Control Center with V1/V2 bar styles, widget layout, icons, logo, workspace markers and the theme/wallpaper pickers. Replaces the Rise bar, which is no longer installed | `monarch-shell/`, `bin/monarch-shell`, `bin/monarch-bar-start`, `install/47-rice.sh` | `bar = "waybar"` in `~/.config/monarch/settings.toml`, or Menu › Style › Bar |
| **Own apps as packages**: MonARCH Code, MonARCH Suite, Notes preinstalled; SoundCraft and MonARCH Film in Menu › Install (`monarch-install-soundcraft`, `monarch-install-film`) | `packages/pkgbuilds/`, `packages/monarch-apps.packages`, `bin/monarch-app-build` | `sudo pacman -R <name>` |
| **Menu search**: typing in the MonARCH menu searches every entry of every submenu; the line under each result shows where it lives (Menu › System) | `bin/monarch-menu` (`--search`), `config/elephant/menus/monarch-search.lua`, `config/walker/config.toml` | — |
| **Omarchy themes**: `monarch theme install <repo>` and `omarchy-theme-install <repo>` accept Omarchy theme repos and convert their colours | `bin/monarch-theme-from-omarchy`, `bin/monarch-theme-install`, `bin/omarchy-theme-*` | `monarch theme remove <name>` |
| **Fix: launcher and menu slow to open**: Walker now runs as a user service that restarts itself (it used to quit with elephant, and every Super+Space then started it from scratch). Menu search reads a cached list: ~25 ms per letter instead of ~2.5 s. The menu, Alt+Tab, emoji and file search hand Walker their request over D-Bus instead of starting a second Walker (~120 ms less), and the launcher has no 0.3 s pop-in animation | `config/systemd/user/walker.service`, `bin/monarch-launcher`, `bin/monarch-menu`, `monarch-search.lua` | `systemctl --user disable --now walker` |
| **Focus timer**: 25 (or 50 / 15) minutes with Do Not Disturb on, then a break; the time left shows in the bar, click it to stop. Super+Ctrl+O, or Menu › Trigger | `bin/monarch-focus`, bar `StatusIndicators.qml` | `monarch-focus stop` |
| **Workspace sets**: save the apps you have open (and their workspaces) under a name, open them all again later; apps already open are left alone. Super+Ctrl+G, or Menu › Trigger › Workspace sets | `bin/monarch-sets`, `~/.config/monarch/sets/` | `monarch-sets remove <name>` |
| **File search in the menu**: up to 6 matching files under the settings when you type (hidden folders and build output skipped, no preview pane). New files show after the next login. Off switch in Menu › Setup | `config/walker/config.toml`, `config/elephant/files.toml` | Menu › Setup › File search › Off |
| **Night light**: warm screen from sunset to sunrise (times worked out from your timezone, no location lookup), or always. Menu › Setup › Night light | `bin/monarch-nightlight`, `hyprsunset` | Menu › Setup › Night light › Off |
| **Phone link** (KDE Connect): one-click setup (installs it, opens the firewall to the local network only); phone notifications, texts, clipboard, send files, ring the phone. Menu › Setup › Phone link, Menu › Share | `bin/monarch-phone` | `sudo pacman -Rns kdeconnect` |
| **Boot menu with the logo**: the USB stick's UEFI menu is now GRUB with a MonARCH theme: the wordmark, "Try MonARCH" and "Install MonARCH", a 10 s countdown. The BIOS menu uses the same logo | `iso/build.sh` | — |
| **Everyday settings in Menu › Setup**: gaps, borders, transparency, blur, animations, keyboard layout, mouse speed, natural scrolling, tap to click, lock after, sleep after, 12/24-hour clock; each a pick list, all searchable | `bin/monarch-setting`, `~/.config/hypr/settings.conf`, `settings.toml` | Pick "(default)" in each list |
| **Corners toggle**: Menu › Style › Corners (or `monarch-corners toggle`) switches windows, the bar, the Control Center, menus and notifications between round (the default) and square | `bin/monarch-corners`, `corners` in `settings.toml`, `~/.config/hypr/corners.conf`, `bin/monarch-theme-apply` | Menu › Style › Corners › Round |
| **Themes**: removed midnight, parchment, glacier, ember, sakura and moss; added **abyss** (ocean teal and sand), **nightshade** (violet and orchid), **carbon** (graphite and orange), **sovereign** (black and crown gold), five wallpapers each. monarch starts on its moon wallpaper (`00-moon.jpg`) | `themes/`, `brand/wallpapers/scenes.sh` | `monarch theme apply <other>` |
| **Each theme remembers its wallpaper**: switching back to a theme brings back the wallpaper you last had on it (any picker, `monarch background next/pick`) | `bin/monarch-background-set`, `bin/monarch-theme-apply`, `~/.local/state/monarch/theme-wallpaper/` | delete that folder |
| **Calculator and text editor**: Omacalc is the preinstalled Calculator (built from source, follows the theme, floats); Notes (Omawrite) opens text and Markdown files. Steam and GNOME Calculator are gone from the optional package list (Steam stays in Menu › Install › Gaming) | `packages/pkgbuilds/omacalc`, `packages/monarch-apps.packages`, `packages/optional.packages`, `install/47-rice.sh`, `config/hypr/windows.conf` | `sudo pacman -R omacalc` |
| **Fix: boot menu picture garbled** (coloured rings, no highlight on the chosen entry) | GRUB reads only plain 8-bit RGB pictures; the background was 16-bit and the highlight used a palette. Both are now written as 8-bit PNG24 | `iso/build.sh` |
| **Fix: bar said "recording" all the time** when an instant-replay app (Glint) kept its replay buffer running | the bar, Super+Ctrl+R and Menu › Trigger counted any `gpu-screen-recorder` as a recording (and "stopping" it ended the replay buffer); `monarch-recording` now decides, skipping recorders in replay mode or started by Glint | `bin/monarch-recording`, `monarch-shell/plugins/hancore.shibumi.status/Service.qml`, `bin/monarch-toggle`, `bin/monarch-menu` |
| **Fix: "Waiting for elephant"** on the USB stick and fresh installs: the launcher's data service is now enabled even where the installer runs without a user session | `install/_common.sh` (`enable_user_unit`) | — |

## Everything by keyboard (round 21)

Every everyday job now works with the arrow keys, Enter and Esc. No mouse needed.

| What | How | Where | Undo |
|---|---|---|---|
| **Uninstall an app**: Menu › Remove › App lists every app in the launcher. Pick one, choose "Yes, remove", type your password. The first answer is always "No". Apps the desktop needs to run show a lock and stay | `bin/monarch-app-remove` | `packages/keep.list` (what is never removed) | reinstall from Menu › Install |
| **Launcher Delete key**: the Uninstall question now works by keyboard (← → to choose, Enter; Cancel is picked first). It and the menu share one keep list, so optional apps (GIMP, Chrome, ...) can be removed and boot snapshots cannot | `brand/app-remove/shell.qml`, `bin/monarch-app` | `packages/keep.list` | — |
| **Screens**: Setup › Monitors changes resolution, zoom, position and on/off by keyboard. After each change it asks "Keep this?" and goes back by itself after 15 s | `bin/monarch-displays` | writes `~/.config/hypr/monitors.conf` | Undo in the question, or edit that file |
| **Bar widgets**: Setup › Bar widgets moves widgets left/right or between sides, and turns them off and on. The bar updates as you go | `bin/monarch-bar-widgets` | `~/.config/omarchy/shell.json` | turn it back on in the same menu |
| **Snip a window**: Super+Shift+S, then W picks the front window; Tab or the arrows pick another; Enter captures | `brand/snip/shell.qml` | — | — |
| **Notification buttons**: Super+Alt+, lists the latest notification's buttons (Open, Reply, ...); Super+Ctrl+, brings back the last one you dismissed | `bin/monarch-notify-act`, `schema/keybinds.toml` | `monarch keys apply` | — |
| **Bluetooth, Wi-Fi, sound**: Setup › Bluetooth opens bluetui, Wi-Fi opens nmtui, Audio opens wiremix: all keyboard apps in a floating window (the mouse apps stay installed) | `bin/monarch-menu`, `packages/base.packages` | — | — |
| **Menu search: the page's own entries first**: type in the menu (Super+Alt+Space) and an entry of the page you are on comes first when it matches ("setup" → Setup, before what is inside it), in a slim accent "Top result" card; Enter or Right opens that section, Left comes back. The other matches follow below it. The line under each result says where it lives ("Menu: Setup") | `config/elephant/menus/monarch-search.lua` (reads the page from `monarch-menu.lua`), `config/walker/config.toml`, `config/walker/themes/monarch/item_menus-monarch-search.xml`, `themes/_templates/walker.css` | delete that `.xml` from `~/.config/walker/themes/monarch/` |
| **Every menu item checked**: all 213 entries were run one by one. Fixed: menu items failing with "Finished with errors" because a new command was never linked into `~/.local/bin` (Phone link, Night light, Workspace sets, Corners): `monarch update` now links any new MonARCH command itself; Web apps install Chrome first when no Chromium-family browser is installed, and use the one that is; "MonARCH notes and rollback" opens this page when you keep no notes of your own | `bin/monarch-migrate`, `bin/monarch-menu` | nothing to undo: links are only added, never replaced |
| **New themes**: Amethyst ASCII, ASCII Hands, Black Moss and Narnia; Vantablack is now Vantablack v2; Harbor is gone (Harbor Dark and Harbor Light stay, and Harbor users move to Harbor Dark). Abyss, Carbon, Nightshade and Sovereign show their last wallpaper as the cover in the theme picker (`preview.jpg`). The Omarchy themes' video wallpapers are left out: wallpapers are still images | `themes/`, `migrations/1797211900.sh` | `monarch theme remove <name>` for a theme you installed; shipped ones come back with an update |
| **Theme from Image**: a launcher app (also Menu › Style › Theme from an image) that takes a picture, reads its colours and makes a full theme from them, with the picture as the wallpaper; light or dark follows the image unless you choose. `monarch theme from-image <image>` does the same from a terminal. **Delete in the theme picker**: on a theme in Super+Ctrl+Shift+Space, Delete asks "Are you sure?" (Cancel first; Enter, Esc) and deletes it. Your own themes are erased; MonARCH's are hidden (`~/.config/monarch/hidden-themes`) so updates don't bring them back; the theme in use switches to MonARCH first; the MonARCH theme can't be deleted | `bin/monarch-theme-from-image`, `bin/monarch-theme-maker`, `bin/monarch-theme-delete`, `share/applications/`, `bin/monarch-rise-brand`, `brand/app-remove/shell.qml`, `migrations/1797212900.sh` | `monarch theme delete --restore <name>` brings a hidden MonARCH theme back |
| **New theme: Monarch Twilight**, made around the MonARCH Chrome wallpaper (Monarch Ash's day turning into MonARCH's night): a dusky mauve background between light and dark, cream text, the wordmark's coral as the accent and mist blue as the second. Six wallpapers, all made from the twilight picture: twilight, nightfall, daybreak, mirror lake, contour lines and minimal | `themes/monarch-twilight/` | delete it in the theme picker, or `monarch theme apply <other>` |
| **Fix: the menu, Alt+Tab, emoji and file search opened the app list** since round 18's speed-up: options were sent to the running launcher in the wrong place, so it ignored them | `bin/monarch-launcher`, `bin/monarch-menu` (options now go in the D-Bus `options` table) | — | — |
| **Fix: "edit settings" entries failed** with "nano: command not found": nano is now installed, and the menu falls back to vim or vi | `bin/monarch-menu`, `packages/base.packages` | — | — |

## Migrations

| Migration | Round |
|---|---|
| `1797189193` | 2: session environment, Rise V2, logo |
| `1797190940` | 3: hyprpaper 0.8, OSD and picker keys, animations, MonARCH theme |
| `1797192258` | 4: bar logo, centred clock, cursor, Nautilus + kitty, Snip, toggles |
| `1797193274` | 5: Windows-10-Big cursor, monarch-fetch, launcher delete, Super+K, no bells, tray stop menu |
| `1797194034` | 6: wallpapers, 4 themes, bar colours, Alt+Tab, battery warnings |
| `1797195100` | 7: boot splash, boot menu, login screen |
| `1797196600` | 7b: lock screen, volume pop-up |
| `1797197800` | 8: live bleeding logo, screensavers |
| `1797198900` | 9: hyprlock fallback, kanagawa red, bar fixes |
| `1797199900` | 10: GTK/Qt colours, folder icons |
| `1797200900` | 11: keyboard menu, launcher-restart fix, keyring, silence (asks for your password) |
| `1797201900` | 12: Caps Lock setting, screen-off/on fix |
| `1797210900` | 21b: menu search: the page's own entries first, Top result card |
| `1797211900` | 22: new themes, Vantablack v2, Harbor removed, theme covers |
| `1797212900` | 23: Theme from Image app, Delete in the theme picker |
| `1797209900` | 21: everything by keyboard: remove apps, screens, bar widgets, notification buttons |
| `1797208900` | 20: themes added and removed, per-theme wallpaper, moon first |
| `1797207900` | 19: replay buffers are not recordings (`monarch-recording`), bar plugins re-staged |
| `1797206900` | 18: launcher and menu speed, Walker service, focus timer, sets, night light, phone |
| `1797205900` | 15: bug sweep, plain snapshot names (asks for your password) |
| `1797204900` | 14: lid and sleep (asks for your password), night light removed, Window style menu |
| `1797203900` | 13b: wallpaper picker follows theme switches |
| `1797202900` | 13: faster launcher, screen zoom, performance mode, bar widgets, game mute (the monarch-ash theme needs no migration) |
