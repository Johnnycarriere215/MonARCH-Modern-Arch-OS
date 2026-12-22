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

## The pipeline
1. Models: write `sculta/<name>.sculta`, then `monarch game models .`
   (or `sculta eval --strict --out assets/models/<name>.glb sculta/<name>.sculta
   --render /tmp/<name>.png` and LOOK at the PNG to check your work).
   Strict mode must pass; never use --no-strict to get past an error.
2. Audio: build music/SFX with soundcraft-cli, bounce to `assets/audio/*.wav`.
3. Scenes and scripts: `main.tscn`, `scripts/*.gd`. Load models with
   `load("res://assets/models/<name>.glb")`.
4. Check: `monarch game check .` (imports assets, compiles every script
   headless). Fix every error it prints before you say you are done.
5. Play: `monarch game run .` (the person runs it; you cannot see the window).

## Rules
- Small steps: change, check, commit (`git add -A && git commit -m ...`).
- Keep models low-poly unless asked; this machine has integrated graphics.
