-- MonARCH — hyprlang compatibility loader for Hyprland >= 0.57
--
-- Hyprland 0.57 dropped hyprlang ("RIP hyprlang"): it reads hyprland.lua and
-- nothing else. Every MonARCH generator (monarch keys apply, monarch theme
-- apply, monarch mode set) still writes hyprlang .conf files, and that is
-- deliberate: rewriting four generators is a bigger, riskier change than
-- teaching Lua to read their output.
--
-- So hyprland.lua calls load(path) on hyprland.conf, and this file walks the
-- hyprlang tree (source =, sections, $variables, bind*, exec-once, monitor,
-- env, workspace, windowrulev2, layerrule, bezier, animation) and replays it
-- through the hl.* API. Golden rule 2 still holds: the TOML is the source of
-- truth, the .conf files are generated from it, and this file only reads them.
--
-- Anything it cannot translate is skipped, never guessed, and written to
-- ~/.local/state/monarch/hypr-compat.log so `monarch doctor` can show it.

local M = {}

local HOME = os.getenv("HOME") or ""
local LOG_PATH = HOME .. "/.local/state/monarch/hypr-compat.log"
local skipped = {}
local vars = {}
local exec_once = {}
local swipe = { enabled = false, fingers = 3 }

local function note(what, where)
  skipped[#skipped + 1] = string.format("%s  (%s)", what, where or "?")
end

local function trim(s) return (s:gsub("^%s+", ""):gsub("%s+$", "")) end

local function expand_home(p) return (p:gsub("^~", HOME)) end

local function split(s, sep, max)
  local out, start = {}, 1
  while true do
    if max and #out == max - 1 then out[#out + 1] = s:sub(start); break end
    local i = s:find(sep, start, true)
    if not i then out[#out + 1] = s:sub(start); break end
    out[#out + 1] = s:sub(start, i - 1)
    start = i + #sep
  end
  for k, v in ipairs(out) do out[k] = trim(v) end
  return out
end

-- $name substitution, longest names first so $accent_alt beats $accent.
local function subst(s)
  local names = {}
  for k in pairs(vars) do names[#names + 1] = k end
  table.sort(names, function(a, b) return #a > #b end)
  for _, k in ipairs(names) do
    s = s:gsub("%$" .. k:gsub("%p", "%%%0"), (vars[k]:gsub("%%", "%%%%")))
  end
  return s
end

local function value(v)
  local l = v:lower()
  if l == "true" or l == "yes" or l == "on" then return true end
  if l == "false" or l == "no" or l == "off" then return false end
  local n = tonumber(v)
  if n then return n end
  return v
end

local COLOR = "^rgba?%b()$"

-- "rgb(a) rgb(b) 45deg" -> { colors = {...}, angle = 45 }; one colour stays a string.
local function color_value(v)
  local parts, angle = {}, nil
  for tok in v:gmatch("%S+") do
    local deg = tok:match("^(%-?%d+)deg$")
    if deg then angle = tonumber(deg) else parts[#parts + 1] = tok end
  end
  if #parts == 1 and not angle then return parts[1] end
  return { colors = parts, angle = angle or 0 }
end

-- Keys hyprlang had and 0.57 removed. Translated elsewhere or dropped on purpose.
local OBSOLETE = {
  ["gestures.workspace_swipe_fingers"] = true,
  ["gestures.workspace_swipe_distance"] = true,
  ["gestures.workspace_swipe_cancel_ratio"] = true,
  ["gestures.workspace_swipe_min_speed_to_force"] = true,
  ["gestures.workspace_swipe_create_new"] = true,
}

-- Keys 0.57 renamed. Verified with `Hyprland --verify-config`.
local RENAMED = {
  ["misc.vfr"] = "debug.vfr",
  ["misc.new_window_takes_over_fullscreen"] = "misc.on_focus_under_fullscreen",
}
-- Keys 0.57 removed outright, with no replacement.
local REMOVED = { ["dwindle.pseudotile"] = true }

local function set(key, raw, where)
  key = key:gsub("%-", "_")
  key = RENAMED[key] or key
  if REMOVED[key] then return end
  if key:match("^plugin%.") then note("plugin option " .. key, where); return end
  if key == "gestures.workspace_swipe" then swipe.enabled = value(raw) == true or value(raw) == 1; return end
  if key == "gestures.workspace_swipe_fingers" then swipe.fingers = tonumber(raw) or 3; return end
  if OBSOLETE[key] then return end
  local leaf = key:match("[^.]+$")
  local v
  if key:match("%.col%.") or leaf:match("^col") or (leaf == "color" and raw:match("rgb")) then
    v = color_value(raw)
  else
    v = value(raw)
  end
  local ok, err = pcall(hl.config, { [key] = v })
  if not ok then note("config " .. key .. ": " .. tostring(err), where) end
end

-- ----------------------------------------------------------------- binds ---

local DIR = { l = "left", r = "right", u = "up", d = "down",
              left = "left", right = "right", up = "up", down = "down" }

local function dispatcher(name, args, where)
  local d, a = hl.dsp, args or ""
  if name == "exec" then return d.exec_cmd(a) end
  if name == "killactive" then return d.window.close() end
  if name == "togglefloating" then return d.window.float({ action = "toggle" }) end
  if name == "fullscreen" then
    if a == "1" then return d.window.fullscreen({ mode = 1 }) end
    return d.window.fullscreen()
  end
  if name == "pseudo" then return d.window.pseudo() end
  if name == "pin" then return d.window.pin() end
  if name == "togglesplit" then return d.layout("togglesplit") end
  if name == "cyclenext" then return d.window.cycle_next() end
  if name == "bringactivetotop" then return d.window.bring_to_top() end
  if name == "exit" then return d.exit() end
  if name == "movefocus" then return d.focus({ direction = DIR[a] or a }) end
  if name == "focusmonitor" then return d.focus({ monitor = a }) end
  if name == "workspace" then return d.focus({ workspace = tonumber(a) or a }) end
  if name == "movetoworkspace" then return d.window.move({ workspace = tonumber(a) or a }) end
  if name == "movetoworkspacesilent" then
    return d.window.move({ workspace = tonumber(a) or a, follow = false })
  end
  if name == "togglespecialworkspace" then
    if a == "" then return d.workspace.toggle_special() end
    return d.workspace.toggle_special(a)
  end
  if name == "movewindow" then
    if a == "" then return d.window.drag() end                 -- bindm
    local mon = a:match("^mon:(.+)$")
    if mon then return d.window.move({ monitor = mon }) end
    return d.window.move({ direction = a })
  end
  if name == "swapwindow" then return d.window.swap({ direction = a }) end
  if name == "resizewindow" then return d.window.resize() end  -- bindm
  if name == "resizeactive" then
    local x, y = a:match("^(%S+)%s+(%S+)$")
    return d.window.resize({ x = tonumber(x), y = tonumber(y), relative = true })
  end
  note("dispatcher " .. name .. " " .. a, where)
  return nil
end

local function bind(kind, rhs, where)
  local f = split(rhs, ",", 4)
  local mods, key, disp, args = f[1] or "", f[2] or "", f[3] or "", f[4] or ""
  local combo = {}
  for m in mods:gmatch("%S+") do combo[#combo + 1] = m:upper() end
  combo[#combo + 1] = key
  local keys = table.concat(combo, " + ")
  local flags = kind:match("^bind(%a*)$") or ""
  local opts = {}
  if flags:find("e") then opts.repeating = true end
  if flags:find("l") then opts.locked = true end
  if flags:find("r") then opts.release = true end
  local dsp = dispatcher(disp, args, where)
  if not dsp then return end
  local ok, err = pcall(hl.bind, keys, dsp, next(opts) and opts or nil)
  if not ok then note("bind " .. keys .. ": " .. tostring(err), where) end
end

-- ----------------------------------------------------------------- rules ---

local function pct(v, axis)
  -- "80%" -> "monitor_w*0.8"; "100%-30%" -> "monitor_w*1-monitor_w*0.3"
  return (v:gsub("(%d+%.?%d*)%%", function(n)
    return string.format("monitor_%s*%s", axis, tonumber(n) / 100)
  end))
end

local function num_or_expr(v, axis)
  return tonumber(v) or pct(v, axis)
end

local MATCH = { class = "class", title = "title", initialclass = "initial_class",
                initialtitle = "initial_title", floating = "float", fullscreen = "fullscreen",
                pinned = "pin", xwayland = "xwayland" }

local function windowrule(rhs, where)
  local f = split(rhs, ",")
  local effect = table.remove(f, 1)
  local rule = { match = {} }
  for _, m in ipairs(f) do
    local k, v = m:match("^([%w_]+):(.*)$")
    local mk = k and MATCH[k:lower()]
    if not mk then note("windowrule matcher " .. m, where); return end
    if mk == "float" or mk == "fullscreen" or mk == "pin" or mk == "xwayland" then
      rule.match[mk] = (v == "1" or v == "true")
    else
      rule.match[mk] = v
    end
  end
  local name, args = effect:match("^(%S+)%s*(.*)$")
  local a = {}
  for t in args:gmatch("%S+") do a[#a + 1] = t end
  local simple = { float = "float", tile = "tile", center = "center", pin = "pin",
                   keepaspectratio = "keep_aspect_ratio", noinitialfocus = "no_initial_focus",
                   noanim = "no_anim", nofocus = "no_focus", noblur = "no_blur",
                   noshadow = "no_shadow", noborder = "no_border" }
  if simple[name] then rule[simple[name]] = true
  elseif name == "size" then rule.size = { num_or_expr(a[1], "w"), num_or_expr(a[2], "h") }
  elseif name == "move" then rule.move = { num_or_expr(a[1], "w"), num_or_expr(a[2], "h") }
  elseif name == "opacity" then rule.opacity = args
  elseif name == "workspace" then rule.workspace = args
  elseif name == "idleinhibit" then rule.idle_inhibit = args
  elseif name == "animation" then rule.animation = args
  elseif name == "suppressevent" then rule.suppress_event = args
  else note("windowrule effect " .. effect, where); return end
  local ok, err = pcall(hl.window_rule, rule)
  if not ok then note("windowrule " .. rhs .. ": " .. tostring(err), where) end
end

local function layerrule(rhs, where)
  local f = split(rhs, ",", 2)
  local effect, ns = f[1], f[2]
  local rule = { match = { namespace = ns } }
  if effect == "blur" then rule.blur = true
  elseif effect == "ignorezero" then rule.ignore_alpha = 0
  elseif effect:match("^ignorealpha") then rule.ignore_alpha = tonumber(effect:match("[%d.]+$")) or 0
  elseif effect == "noanim" then rule.no_anim = true
  else note("layerrule " .. rhs, where); return end
  local ok, err = pcall(hl.layer_rule, rule)
  if not ok then note("layerrule " .. rhs .. ": " .. tostring(err), where) end
end

local function workspacerule(rhs, where)
  local f = split(rhs, ",")
  local rule = { workspace = table.remove(f, 1) }
  for _, opt in ipairs(f) do
    local k, v = opt:match("^([%w%-_]+):(.*)$")
    if k then rule[k:gsub("%-", "_")] = value(v) else note("workspace option " .. opt, where) end
  end
  local ok, err = pcall(hl.workspace_rule, rule)
  if not ok then note("workspace " .. rhs .. ": " .. tostring(err), where) end
end

local function monitor(rhs, where)
  local f = split(rhs, ",")
  if f[2] == "disable" then
    pcall(hl.monitor, { output = f[1], disabled = true }); return
  end
  local spec = { output = f[1], mode = f[2] or "preferred", position = f[3] or "auto", scale = f[4] or "auto" }
  local ok, err = pcall(hl.monitor, spec)
  if not ok then note("monitor " .. rhs .. ": " .. tostring(err), where) end
end

-- ----------------------------------------------------------------- parse ---

local function parse(path, depth)
  depth = depth or 0
  if depth > 16 then note("source depth exceeded", path); return end
  local fh = io.open(expand_home(path), "r")
  if not fh then note("missing file", path); return end
  local section = {}
  local n = 0
  for raw in fh:lines() do
    local line = raw
    n = n + 1
    local where = path .. ":" .. n
    line = line:gsub("##", "\1"):gsub("#.*$", ""):gsub("\1", "#")
    line = trim(line)
    if line == "" then goto continue end
    if line == "}" then table.remove(section); goto continue end
    local open = line:match("^([%w%._%-:]+)%s*{$")
    if open then section[#section + 1] = open; goto continue end
    local k, v = line:match("^([^=]-)%s*=%s*(.*)$")
    if not k then note("unparsed line: " .. line, where); goto continue end
    k = trim(k)
    if k:sub(1, 1) == "$" then vars[k:sub(2)] = subst(v); goto continue end
    v = subst(v)
    if section[1] == "plugin" then goto continue end
    if k == "source" then
      -- Server mode has its own startup apps (monarch startup --server)
      if MONARCH_PROFILE == "server" and v:match("autostart%-user%.conf$") then
        v = v:gsub("autostart%-user%.conf$", "autostart-server.conf")
      end
      parse(v, depth + 1)
    elseif k:match("^bind%a*$") then bind(k, v, where)
    elseif k == "exec-once" then exec_once[#exec_once + 1] = v
    elseif k == "exec" then exec_once[#exec_once + 1] = v
    elseif k == "monitor" then monitor(v, where)
    elseif k == "env" then
      local name, val = v:match("^([^,]+),(.*)$")
      if name then pcall(hl.env, trim(name), trim(val)) end
    elseif k == "workspace" then workspacerule(v, where)
    elseif k == "windowrulev2" or k == "windowrule" then windowrule(v, where)
    elseif k == "layerrule" then layerrule(v, where)
    elseif k == "bezier" then
      local f = split(v, ",")
      pcall(hl.curve, f[1], { type = "bezier", points = {
        { tonumber(f[2]), tonumber(f[3]) }, { tonumber(f[4]), tonumber(f[5]) } } })
    elseif k == "animation" then
      local f = split(v, ",")
      local a = { leaf = f[1], enabled = f[2] == "1", speed = tonumber(f[3]), bezier = f[4] }
      if f[5] and f[5] ~= "" then a.style = f[5] end
      if not a.enabled then a = { leaf = f[1], enabled = false } end
      local ok, err = pcall(hl.animation, a)
      if not ok then note("animation " .. v .. ": " .. tostring(err), where) end
    elseif k == "hyprbars-button" then
      -- windows-mode plugin; nothing to do without hyprbars loaded
    else
      local key = (#section > 0 and (table.concat(section, ".") .. ".") or "") .. k
      set(key, v, where)
    end
    ::continue::
  end
  fh:close()
end

function M.load(path)
  parse(path, 0)
  if swipe.enabled then
    pcall(hl.gesture, { fingers = swipe.fingers, direction = "horizontal", action = "workspace" })
  end
  if #exec_once > 0 then
    local cmds = exec_once
    hl.on("hyprland.start", function()
      for _, c in ipairs(cmds) do hl.exec_cmd(c) end
    end)
  end
  os.execute("mkdir -p '" .. HOME .. "/.local/state/monarch'")
  local log = io.open(LOG_PATH, "w")
  if log then
    log:write("# hyprlang -> Lua translation, " .. os.date("%Y-%m-%d %H:%M:%S") .. "\n")
    log:write(string.format("# %d item(s) not translated\n", #skipped))
    for _, s in ipairs(skipped) do log:write(s .. "\n") end
    log:close()
  end
end

return M
