-- MonARCH — Hyprland entry point (Hyprland >= 0.57 reads only this file)
--
-- The real configuration is still hyprland.conf and everything it sources,
-- all generated or shipped by MonARCH. monarch-compat.lua replays that tree
-- through the Lua API. See the header of monarch-compat.lua for why.
--
-- Personal Lua that hyprlang cannot express goes in ~/.config/hypr/user.lua,
-- which is loaded last and never overwritten.

local dir = os.getenv("HOME") .. "/.config/hypr/"

-- greetd starts the session with a bare system PATH. Every monarch-* command,
-- the bar launcher and user tools live in ~/.local/bin, so put it first.
-- (Found on the first real boot: autostart silently ran nothing of ours.)
local path = os.getenv("PATH") or "/usr/local/bin:/usr/bin"
local localbin = os.getenv("HOME") .. "/.local/bin"
if not path:find(localbin, 1, true) then hl.env("PATH", localbin .. ":" .. path) end

-- The XDG base directories, spelled out. Some programs (Quickshell Rise among
-- them) treat "unset" as a literal "undefined" path and cannot save state.
local home = os.getenv("HOME")
for var, sub in pairs({ XDG_CONFIG_HOME = "/.config", XDG_DATA_HOME = "/.local/share",
                        XDG_STATE_HOME = "/.local/state", XDG_CACHE_HOME = "/.cache" }) do
  if (os.getenv(var) or "") == "" then hl.env(var, home .. sub) end
end
-- greetd does not set XDG_SESSION_CLASS either. Nautilus' file indexer
-- (localsearch) only starts when it is "user", so file search never worked.
if (os.getenv("XDG_SESSION_CLASS") or "") == "" then hl.env("XDG_SESSION_CLASS", "user") end
-- Laptop or server mode (bin/monarch-server). Chosen at the login screen
-- (MONARCH_PROFILE from the greeter), by a boot option (monarch.profile=server
-- on the kernel command line), or by the saved default in
-- /var/lib/monarch/profile. Same system and files either way; only what
-- starts with the session differs. Everything started below sees it.
local function read1(f)
  local fh = io.open(f, "r"); if not fh then return nil end
  local v = fh:read("*l"); fh:close(); return v
end
local profile = os.getenv("MONARCH_PROFILE")
if profile ~= "server" and profile ~= "laptop" then
  profile = ((read1("/proc/cmdline") or ""):match("monarch%.profile=(%a+)"))
          or read1("/var/lib/monarch/profile") or "laptop"
end
if profile ~= "server" then profile = "laptop" end
MONARCH_PROFILE = profile
hl.env("MONARCH_PROFILE", profile)
local compat = dofile(dir .. "monarch-compat.lua")
compat.load(dir .. "hyprland.conf")

-- Dropdown terminal (Super+`): start kitty the first time the special
-- workspace is summoned. Replaces the `on-created-empty` workspace rule,
-- which Hyprland 0.57 flags as deprecated on every login.
hl.on("workspace.created", function(ws)
  if ws and ws.name == "special:dropdown" and ws.is_empty then
    hl.exec_cmd("kitty --class monarch-dropdown")
  end
end)

local user = io.open(dir .. "user.lua", "r")
if user then user:close(); dofile(dir .. "user.lua") end
