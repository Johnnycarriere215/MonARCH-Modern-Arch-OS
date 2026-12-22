# AI rules

These files tell the local AI models how to work. Edit them here or in the
dashboard (⚙ › AI rules); changes apply to the next conversation.

- `general-coding.md`: used by OpenCode on this machine for every session.
- `game-dev.md`, `3d-modeling.md`, `music.md`, `web-dev.md` (websites and
  apps): OpenCode agents of the same names (switch with Tab in
  OpenCode), and modes in the dashboard chat.

Add your own: any new `.md` file here shows up in the dashboard editor and as
a chat mode. A copy of every saved version is kept in `.history/`.

They work with Claude Code too: add a line such as `@~/AI-Rules/game-dev.md`
to a project's `CLAUDE.md` (or `@~/AI-Rules/general-coding.md` to
`~/.claude/CLAUDE.md` for every project).
