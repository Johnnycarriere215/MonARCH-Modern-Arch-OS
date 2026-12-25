# 13 — Server mode, local AI, MonARCH Link and the dashboard

One machine, two ways to start. **Laptop mode** is MonARCH as usual.
**Server mode** is the same OS, the same files and settings, with a lighter
startup for running all night: Waybar instead of the Rise bar, its own
startup apps, the lid closed keeps it running, the screen hides and locks
after 2 minutes, and the local AI, the dashboard engine and remote desktop
start by themselves. Installed everywhere, off until you switch it on.

## Switching

| How | What |
|---|---|
| `monarch server on` / `off` | Says exactly what changes (lid, battery, lock), saves it, offers a restart |
| Login screen, **F2** (or click the mode line) | Pick the mode for this login only |
| MonARCH menu › System › Server & AI › Server mode | The same switch, as a window |
| `monarch.profile=server` on the kernel line | Force it from the boot menu |

`monarch server status` shows the saved mode and the running one.
Server mode's startup apps: `monarch server startup list|add|remove`
(`~/.config/hypr/autostart-server.conf`; laptop mode keeps `autostart-user.conf`).

**Lid closed:** keeps running, on the charger or on battery (a logind
inhibitor, `monarch-lid-inhibit.service`; nothing in `logind.conf` changes).
**Battery:** the dashboard shows a warning, and all AI work is saved and
stopped (below); at 5 % the machine shuts down cleanly.
**Screen:** idle 2 minutes → locked and switched off (`hypridle-server.conf`).
A remote-desktop session keeps it hidden and locked here while you work from
the other machine.

## Local AI — `monarch ai`

llama.cpp (`llama-server` in router mode) with up to four models, **one in memory
at a time**:

| | Model | For | Speed on the reference laptop (i7-8665U, CPU) |
|---|---|---|---|
| `chat` | Qwen3.5 4B Q4_K_M (2.7 GB) | chatting, running the dashboard; not code | ~7.5 tokens/s writing |
| `fast` | Qwen3.6 35B-A3B UD-Q4_K_M (22.1 GB), 64k context | coding with tools (OpenCode); a mixture of experts, ~3B parameters work per word | ~7.6 tokens/s writing, ~26 reading |
| `code` | Qwen3.8 27B UD-Q4_K_M (16.6 GB), 64k context | the hardest coding problems; dense, so slow here | ~1.2 tokens/s writing, ~3.9 reading |
| `muse` | Muse Glimmer 1.5 30B Q6_K (22.9 GB), 64k context; optional, used when it is in `~/models` | writing and everything else | ~1 token/s writing, ~4 reading |

- `monarch ai use chat|fast|code|muse` switches, and so do the buttons in the
  dashboard's **models** bar (one per model; the loaded one is lit). If another model is loaded it asks
  first (and says when it is busy answering), unloads it, checks it is gone,
  then loads the new one. The dashboard asks the same question.
- `monarch ai done` unloads the loaded model and frees its memory.
- On the reference laptop OpenCode's first answer takes ~11 minutes with `fast`
  (its own instructions are ~6,400 tokens to read) and ~38 with Muse.
- Server mode loads the fast coding model at startup (the next installed one if
  `fast` is not there; `MONARCH_AI_DEFAULT=chat|fast|code|muse monarch ai setup` changes it); laptop mode loads nothing
  until you ask (`monarch ai start`).
- Pure CPU beats the Intel UHD 620 here for both reading and writing
  (`monarch ai bench`), so the graphics chip is not used (`no-op-offload`).
- API: `http://127.0.0.1:8080/v1` (OpenAI-compatible), model `chat`, `fast`, `code` or `muse`,
  with the key from `monarch ai key`. From your devices over Link:
  `http://<Link address>:8080/v1`. Never open to the internet: the firewall
  only lets in `tailscale0`.
- OpenCode is set up for every installed model (`~/.config/opencode/opencode.json`, provider
  `monarch`, default `monarch/fast`). Another machine's OpenCode:

  ```json
  { "$schema": "https://opencode.ai/config.json",
    "providers": { "monarch": {
      "name": "MonARCH server",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://<Link address>:8080/v1", "apiKey": "{env:MONARCH_AI_KEY}",
                  "headerTimeout": false, "chunkTimeout": false },
      "models": {
        "code": { "modelID": "code", "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }, "limit": { "context": 65536, "output": 8192 } },
        "fast": { "modelID": "fast", "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }, "limit": { "context": 65536, "output": 8192 } },
        "chat": { "modelID": "chat", "capabilities": { "tools": true, "input": ["text"], "output": ["text"] }, "limit": { "context": 32768, "output": 8192 } } } } },
    "model": "monarch/fast" }
  ```

- A new machine: `monarch ai install` (builds the latest llama.cpp, downloads
  the chat, fast and smart models and Whisper with checksums, ~42 GB, asks first;
  Muse is not downloaded, but is used if you put it in `~/models`).

### Priorities and battery

- **Transcription (Whisper)** runs beside the loaded model only when it fits
  in memory without swapping; the model comes first. `monarch ai favor
  whisper` (or the dashboard) turns that round: transcription gets every core,
  and an idle model is unloaded if memory is short (a busy one is never cut
  off). `monarch ai favor model` switches back.
- **On battery** (`monarch ai battery pause`, the default): jobs stop at once
  (transcription runs in 5-minute pieces, finished pieces are kept), the
  model finishes the answer it is writing (up to 2 minutes, 20 s below 20 %),
  its conversation memory is saved to disk, then it is unloaded. All of it is
  written down, so even a power cut loses nothing. Plugged back in, the model
  is reloaded with that memory and the jobs carry on. Alerts show in the
  dashboard. `monarch ai battery keep` turns this off.

## MonARCH Link — `monarch link`

Tailscale, set up for MonARCH: `monarch link setup` signs this machine in
(you sign in on each device once). Then `monarch link` shows its address,
the dashboard, the AI address and your devices. Only Link devices can reach
the dashboard (7700), the AI (8080) and remote desktop.

**Remote desktop:** Sunshine on this machine, Moonlight on yours. The
dashboard's **▶ moonlight** button starts it, waits until it can actually
stream and then opens Moonlight (in the desktop app; elsewhere it shows the
command). **pair moonlight** pairs a device once: the dashboard sets
Sunshine's admin login for you (a random one, `~/.config/monarch/sunshine.creds`)
and types the PIN in. Sunshine started before anyone signed in has no screen;
the engine restarts it once you are signed in. `monarch link pair` still opens
Sunshine's own page. While someone is connected the session runs on a virtual screen, the laptop's
own screen stays off and locked, and its keyboard and touchpad are disabled.

## The dashboard

`monarch-agentd` (user service, port 7700, token in
`~/.config/monarch/agent.token`) serves the dashboard and its API. The eye in
the middle is wired to every subsystem (CPU, memory, storage, power, local AI,
jobs, Link, remote desktop): its fibres light toward what is busy and code
rains in the pupil while the AI writes. Panels: jobs, footage upload,
chat with the chat model, live events. Colours: HANCORE's themes (Mecha no
Onna by default), switchable in the top bar.

The eye follows the mouse and flinches when you click; after a few seconds
without the mouse it goes back to watching whatever is busiest. On a phone it
reacts to taps only.

- On this machine: MonARCH menu › System › Server & AI › Dashboard.
- From anywhere: the site (the AndBoom repo, password-protected) talks to this
  machine over Link. Make the engine reachable over HTTPS on your tailnet,
  then allow the site (the first time, Tailscale may print a link to allow
  HTTPS for your devices; open it, then run it again):

  ```bash
  monarch link web https://<site>
  ```

  In the site: ⚙ → `https://<machine>.<tailnet>.ts.net` and the token. The
  device you use must be on your Link (Tailscale signed in); a plain
  `http://` Link address does not work from an https site.
- From another of your devices without the site: `http://<Link address>:7700`.
- **⟳ restart** (top bar): restarts the machine into server or laptop mode
  (you pick; it is saved as the default). It comes back by itself, nobody has
  to sign in: the dashboard engine (your services start at boot), Link, ssh,
  and in server mode the local AI with its default model. Remote desktop waits
  for a sign-in: the dashboard pops up a **sign in** box (in your theme), you
  type your password and the machine opens its desktop. Every open dashboard says **restarting** with a
  timer until it is back, not "offline". Needs `monarch server install` once
  (a polkit rule lets the wheel group restart and pick the mode without a
  password; nothing else).

- **Sign in from the dashboard:** `monarch-remote-login.socket` (root,
  installed by `monarch server install`) takes your password from the
  dashboard engine and hands it to greetd, the login screen, which checks it
  with PAM like the login screen does. Only your own account, only when it has
  no desktop yet, five tries a minute; the password is never stored or logged.
- **Work on it:** **⌁ ssh** opens a terminal on the machine (`tmux` session
  `pc-ssh`, so it survives a dropped connection); **◇ opencode** opens OpenCode
  on the machine in the project you pick, with its local models. The desktop
  app opens them as windows on your computer; a browser shows the command.
- **▾ terminals** (top bar): every kitty window and tmux pane on the machine,
  what runs in it, a live view of its screen and a box to type into it (plus
  Ctrl-C, Tab, arrows). kitty needs `listen_on` (in MonARCH's kitty.conf);
  windows opened before that are not listed.
- **AI keys** ([14]): a key per device that works like a hosted API key, in
  OpenCode, Codex or any app that lets you set the address. The address is
  `https://<machine>:8443/v1` (tailnet only, set up by `monarch link web`) or
  `http://<machine>:8080/v1`. It speaks the OpenAI chat and Responses APIs and
  the Anthropic Messages API (key as `Authorization: Bearer` or `x-api-key`).
  Ask for any model by name; one that is not in memory is loaded first (a few
  minutes) and the other unloaded. The key dialog has ready-to-paste setups
  for each kind of app. Each key is shown once;
  revoke it and only that device stops. Also `monarch ai key new <name>`,
  `monarch ai key list`, `monarch ai key revoke <name>`. Keys live in
  `~/.config/monarch/ai-remote.keys`; the machine's own key (`ai.key`) is
  separate. Adding or revoking restarts the AI (about 30 s) and reloads the
  model that was loaded.
- **AI rules** (✎ rules in the chat, or ⚙ › AI rules): the instructions the
  models follow, as Markdown files in `~/AI-Rules` (general coding, game dev,
  3D modeling, music making; add your own). Edit and save in the dashboard and
  the machine uses them from the next message: OpenCode on this machine reads
  `general-coding.md` in every session and has one agent per other file
  (switch with Tab), and the dashboard chat has them as modes. The last 20
  saved versions of each are in `~/AI-Rules/.history`; "restore default" puts
  MonARCH's version back.
- **Chat:** the conversation lives only in the open page and is forgotten
  when the model is unloaded (or with **clear**).
- **Sound:** in server mode the machine's own speakers stay muted; while you
  are connected with Moonlight the sound plays on the device you connect
  from. Laptop mode leaves sound alone.
- **System update** (⇪ update in the top bar; the number is how many
  updates are waiting): asks for the update password, then takes a snapshot,
  updates the system packages, MonARCH and AUR, and restarts. It comes back as
  it was: same mode, the same model loaded, jobs carry on; sign in from the
  dashboard after the restart as usual. If a step fails it does not restart,
  and the log shows in the same box. Set the password on the machine with
  `monarch server update-password` (use a new one, not your login password;
  only a salted hash is kept). From a terminal: `monarch update --restart`.
- **Maintenance** (⚒ maintenance in the top bar, or `monarch server
  maintenance on|off|shutdown`): pauses the running jobs and stops the AI so
  you can work on the machine; the dashboard shows MAINTENANCE. **Shut down
  for maintenance** does the same and then powers it off (turn it back on with
  its power button: the dashboard can't). It starts again in maintenance, with
  no model and no jobs, until you press **end maintenance**.
- **Getting the laptop back from a remote session:** while you stream, the
  laptop's own screen and keyboard are off. If the stream drops (the PC sleeps,
  the network goes), they come back by themselves after 90 seconds; opening the
  lid brings them back at once, and so does `monarch-server remote reclaim`
  (bind it to a key, e.g. the power button). You land on the lock screen.
- **Stay awake:** `touch ~/.config/monarch/stay-awake` and nothing idles any
  more, in either mode (no screensaver, idle lock, screen off or sleep), like
  the shell's idle inhibitor left on; delete the file to undo (takes effect at
  the next sign-in, or stop `hypridle` now).
- **The lid:** closing it locks the screen right away. In server mode nothing
  else changes (the AI, jobs, Link and remote desktop keep running); in laptop
  mode it then sleeps as before.

**Jobs:** transcribe (Whisper small.en → .txt, .srt, .json in
`~/Server/output`); edit (the transcript goes to the loaded local model or to
Claude, which returns the ranges to keep; ffmpeg renders `.edit.mp4`).

### Add-ons in the dashboard

- **Night shift** (+ task): work for the local AI while you sleep, each task
  with its own start time (once, every day or weekdays) and time limit.
  *Code* tasks run OpenCode headless in a separate git worktree of the project
  (your own checkout is not touched while it works), run the tests (the command you give, or
  `npm test` / `cargo test` / `pytest` / Godot's headless check when it finds
  one), then commit and push straight to the default branch, and bring your own
  folder up to date when nothing in it is unsaved. It recovers by itself:
  when the AI stops, runs out of time, writes only notes or breaks the tests, a
  fresh AI goes on from what is there and is told what went wrong (four tries a
  turn, three turns; other due tasks go in between). It waits when the AI
  service, the network or the power is away, continues after a restart of the
  engine or the machine, and redoes its work on top of newer commits. Only when
  all twelve tries fail, or with **review first**, the work goes to the branch
  `nightshift/<id>`, with **merge** and **throw away** in its report; the next
  tasks run either way. Broken code never reaches the default branch, which is
  never force-pushed. *3D* tasks have the model write a
  Sculta script (using Sculta's own reference and recipes), check it with
  `sculta eval --strict`, retry with the errors up to six times, and save GLB,
  STL, STEP and a preview in `~/3D/sculta/<name>/`. One task runs at a time;
  tasks wait during maintenance and system updates. Reports are kept 30 days
  (`~/.local/share/monarch/nightshift/reports`).
- **Ask about a project** (chat mode *project: …*): the engine keeps a small
  full-text index of the project's tracked text files
  (`~/.local/state/monarch/codeindex`, a few MB each, updated as files change),
  sends the model only the best few excerpts and asks for `file:line`
  citations. It uses the small chat model, unless another model is busy
  working, then it borrows that one rather than interrupting it.
- **Playtest**: add a Godot project (on the machine, or `owner/name` on
  GitHub). Every 10 minutes it looks for new commits and exports a Linux
  build (Android too only if you switch **+📱** on for that game). The last
  five builds are kept (`~/.local/share/monarch/playtest`); Godot's export
  templates are fetched once and only the platforms used are kept (~150 MB).
  The desktop app's **▶ play** downloads the build and starts it.
- **Clipboard**: text shared between the dashboard, the apps (tray: *Share my
  clipboard* / *Paste the latest shared clip here*) and the machine itself.
  The last 20 clips, up to 100 kB each, in a file only you can read;
  **clear all** forgets them.
- **Files to your PC**: during a remote desktop session a small "⇢ to my
  PC" box sits at the right edge of the remote screen (on every workspace).
  Drag files from the remote desktop onto it: the MonARCH app on your PC
  fetches each into `~/Downloads/MonARCH` and opens its **shelf**, a small
  window you drag the file out of into any app (switch workspace with Super+N
  while dragging). Moonlight itself cannot carry a drag out of its window,
  hence the box. Files are offered for a day and never copied on the machine;
  the dashboard (clipboard card) lists them for the phone or a browser.
- **Backups**: your PC's projects go to a restic store on the machine
  (`~/Backups/pc`, deduplicated and compressed). In the desktop app on the PC:
  **back up this PC** (needs `restic` on the PC and Tailscale SSH to the
  machine). It backs up now and every night at 03:30, skipping build output
  and caches, and keeps 7 daily, 4 weekly and 6 monthly backups. Delete one,
  or everything older than N days, from the dashboard; it warns past 50 GB.
- **Ad blocking**: `monarch server adblock` installs AdGuard Home with DNS on
  the machine's Tailscale address only and its admin page on this machine
  (published to the tailnet at `https://<machine>:8445`). Then in the
  Tailscale admin page, DNS: add the machine as a nameserver and turn on
  *Override DNS servers*. Lookups go out encrypted (DNS over HTTPS). If the
  machine is off, devices that use it cannot look names up: turn Tailscale
  off on them or undo the override. `monarch server adblock off` stops it.
- **Apps**: the latest MonARCH app builds (Arch package, .deb, AppImage, APK)
  for download, from `~/.local/share/monarch/apps`.
- **Notices**: night shift results, builds, backups, waiting updates, a full
  disk, heat and the ad blocker being down are numbered notices
  (`/api/notices`); the MonARCH app shows each as a notification.

### Settings, arcade and the newer cards
- **⚙ settings** (saved per device): what the eye does (follow the cursor, react
  to clicks, moods), theme, sounds, screensaver, your name on score boards, which
  cards show and in what order. Changing the address or token is at the bottom.
  In the desktop app, *move and resize the windows* lets you drag cards around.
- **Ctrl+K** (or ⌕) finds any card, game or action.
- **Arcade:** ▶ in the games card plays a Godot game in the browser, on a PC or a
  phone (with on-screen buttons). The engine builds a web version from a copy of the
  project, one at a time at low priority, and again after the AI changes it. Games
  run in a sandboxed frame that cannot see the dashboard or its token, so saved
  games inside the browser do not last. C# games and native extensions do not work.
- **Bugs** are written down per game and go to the AI only when you send them.
  **High scores** appear only in games where you asked for them.
- **Zip for a friend:** a Linux and a Windows version in one file.
- **Files** shows Games, Projects, Documents, Downloads, Pictures, Videos, Music and
  3D from the home folder. Hidden files, keys and names with "password" or "secret"
  are left out; uploads never replace a file and nothing can be deleted.
- **Sites** are checked every four minutes; two misses in a row count as down, and
  the machine's own internet being out does not.
- Briefing, notes, devices, gallery and AI report need no setup. Cards that are
  hidden or off the screen ask the machine for nothing.

The code is in `share/agentd/monarch_extras.py` and `share/dashboard/extras.js`;
state is in `~/.local/state/monarch/`, builds in `~/.local/share/monarch/arcade`.

**Touch controls in the arcade:** on a phone every game gets a stick, A (Space),
B (E), Esc and Enter. The build reads the game's input map and scripts, so
**keys** holds a button for each other key the game uses, with its name. When
a game captures the mouse (3D cameras), dragging on the picture looks around, a
tap clicks, and **fire** and **aim** are the left and right buttons (dragging
from them keeps aiming). Games that do not capture the mouse get touches as
usual. Nothing has to be added to a game (`share/agentd/arcade.js`).

**Multiplayer in the arcade:** a game with a script called `arcade_host.gd` gets its own match server. It starts when the first player joins and closes when everyone has left. The page finds it at `window.monarchServer` (a WebSocket address), and the script is started with `-- --port N` on 127.0.0.1.

## Games — `monarch game`

`monarch game new <name> [--2d|--3d]` makes a Godot 4 project in `~/Games`
set up for AI agents (`--2d`: pixel-art settings and a starter sprite): `AGENTS.md` explains the pipeline, `opencode.json` adds Sculta (3D
models from short scripts) and SoundCraft (the DAW, headless) as MCP tools.
`monarch game models|check|run|open|agent <name>`.

**Dashboard [22] games.** Name a game, pick **2D** or **3D**, describe it and
choose when the AI builds it (now, tonight, or just make the project). 2D
games use pixel-art sprites (Pixelorama / `monarch-sprite`); 3D games use
Sculta models. The build runs as a Night shift task with the `game-dev` agent
and `monarch game check` as its test. Each game then has **+ ask** (more work
for the AI), **art** (opens its sprites in Pixelorama on the machine) and **▶**
(adds it to playtest). API: `GET/POST /api/games`,
`POST /api/games/<name>/more|open-art`.

**Sprites (Pixelorama).** `monarch-sprite` is the bridge between the pixel
editor Pixelorama (`pixelorama-bin` from the AUR) and Godot:
`sheet` packs PNG frames into a sheet plus a SpriteFrames `.tres` for
`AnimatedSprite2D/3D`; `export` runs Pixelorama headless on a `.pxo` or PNG
(sheet, scale, tag, frame range); `open` opens the editor. Pixelorama runs only
while it works, in a scope capped at 1.5 GB RAM and 1.5 cores, at nice 19 with
idle disk priority, so it uses nothing in between. The menu entry is
overridden to open it the same way. The game-dev AI rules tell agents to draw
first versions as real PNGs and wire them up with `monarch-sprite`. The engine
reports it in `/api/status` (`pixelorama`) and `/api/sprites` (recent work).

## Home VPN — `monarch-vpn`

WireGuard (`wg0`, 10.8.0.0/24, UDP 51820) with WGDashboard as its web page
(port 10086), for reaching home from networks without Tailscale.

- **Firewall (ufw):** 51820/udp from anywhere; 10086/tcp only from the home
  LAN and the VPN subnet (Tailscale reaches it too); VPN clients may route out.
  Forwarding: `/etc/sysctl.d/99-wireguard.conf`; NAT masquerade in `wg0.conf`.
- **Public name:** `/usr/local/bin/duckdns-update.sh` on a 5-minute timer,
  reading `/etc/duckdns.env` (mode 600). `monarch-vpn duckdns` asks for the
  name and the token (hidden) and points every profile at it.
- **Router:** forward UDP 51820 to the laptop's LAN address, and give the
  laptop a fixed DHCP reservation. If the router's WAN address differs from
  your public IP, the ISP uses CGNAT and port forwarding cannot work.
- **Profiles:** `monarch-vpn export` writes `~/VPN/<name>.conf` and a QR PNG
  (mode 600); `monarch-vpn qr <name>` draws the QR in the terminal.
  The dashboard's **vpn** card shows who is connected, the QR codes and
  profile downloads, so the MonARCH app on the PC and phone has them too.
- **Web page password:** `monarch-vpn password` (you type it; it is stored as
  a bcrypt hash only).
- `monarch-vpn status`; a root timer writes the public status (names,
  addresses, last handshake; never keys) to `/run/monarch/vpn.json` for the
  engine (`/api/vpn`).

## Undo

`monarch server off` and restart. To remove the pieces:
`sudo systemctl disable monarch-profile.service`,
`systemctl --user disable --now monarch-agentd`, `monarch ai stop`.
Models stay in `~/models` until you delete them.
