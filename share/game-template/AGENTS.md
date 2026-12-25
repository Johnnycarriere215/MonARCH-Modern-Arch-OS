# @NAME@ — a Godot 4 game, made with AI agents

Read this first. You are working in a Godot 4.8 project on MonARCH.

## Tools you have
- **Godot 4.8** (`godot`). GDScript 2.0, Forward+/Mobile renderer. Y-up, metres.
- **Sculta** — 3D models from short scripts (`sculta spec` prints the whole
  language in ~500 tokens; read it before writing models). Z-up, metres; its
  `.glb` export is what Godot imports. MCP server `sculta` (tools: eval,
  inspect, tx, export) is configured in opencode.json, or use the CLI.
- **SoundCraft** — the DAW, headless (`soundcraft-cli`; MCP server
  `soundcraft`). `soundcraft-cli commands` lists every command. It may only
  read this project and write to `assets/audio/` and `music/`.
- **Sprites** — pixel art for 2D games and for 3D billboards, decals, UI and
  textures. The person edits art in **Pixelorama**; you draw the first version
  as real PNGs with a short Pillow script (one palette, transparent
  background, 1-px dark outline), into `art/<thing>/<anim>_<n>.png`. Then
  `monarch-sprite sheet art/<thing>_<anim>.png art/<thing>/<anim>_*.png --fps 10 --name <anim> --godot`
  writes the sheet + a SpriteFrames `.tres` for `AnimatedSprite2D` /
  `AnimatedSprite3D`. A `.pxo` the person saved in Pixelorama is re-exported
  with `monarch-sprite export art/<x>.pxo --sheet -o art/<x>.png`
  (`--tag <anim>`, `--scale 4`). `monarch-sprite --help` for the rest.

## The pipeline
1. Models: write `sculta/<name>.sculta`, then `monarch game models .`
   (or `sculta eval --strict --out assets/models/<name>.glb sculta/<name>.sculta
   --render /tmp/<name>.png` and LOOK at the PNG to check your work).
   Strict mode must pass; never use --no-strict to get past an error.
2. Sprites: PNG frames → `monarch-sprite sheet ... --godot` → use the `.tres`.
   Tell the person they can touch them up with `monarch-sprite open art/<x>.png`.
3. Audio: build music/SFX with soundcraft-cli, bounce to `assets/audio/*.wav`.
4. Scenes and scripts: `main.tscn`, `scripts/*.gd`. Load models with
   `load("res://assets/models/<name>.glb")`.
5. Check: `monarch game check .` (imports assets, compiles every script
   headless). Fix every error it prints before you say you are done.
6. Play: `monarch game run .` (the person runs it; you cannot see the window).

## The arcade (the game also runs in a browser)
The person plays it in the dashboard, on a PC or a phone, so it must work as a
web export: Compatibility renderer, no threads, no C#/GDExtension, no reading
files outside `res://` and `user://`. To find resources in a folder use
`ResourceLoader.list_directory("res://…")`, never `DirAccess` (exported games
have no plain folders). On phones an on-screen pad sends the arrow keys and
WASD, A = Space, B = E, and Enter and Esc: make the game fully playable with
those keys (or mouse, which taps act as), and start from a key or click. For a
mouse-look camera use `Input.MOUSE_MODE_CAPTURED` and
`InputEventMouseMotion.relative`: on phones dragging does the same, and left and
right click get their own buttons. Every other key in the input map gets a
button with its action's name.
Add high scores only when the person asks for them.

## Rules
- Small steps: change, check, commit (`git add -A && git commit -m ...`).
- Keep models low-poly unless asked; this machine has integrated graphics.
