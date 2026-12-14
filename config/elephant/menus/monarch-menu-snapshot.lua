-- GENERATED from bin/monarch-menu's sections — regenerate rather than edit.
-- MonARCH menu (Super+Alt+Space) on Walker's own menus: Left goes back,
-- Right / Enter opens, Esc closes (keys: config/walker/config.toml).
Name = "monarch-snapshot"
NamePretty = "Snapshots"
Parent = "monarch"
Cache = false
FixedOrder = true
History = false
HideFromProviderlist = true
SearchName = false

-- shell-quote one label for `monarch-menu --do`
local function q(s) return "'" .. s:gsub("'", "'\\''") .. "'" end

function GetEntries()
    local entries = {}
    local h = io.popen("monarch-menu --list snapshot 2>/dev/null")
    if not h then return entries end
    for line in h:lines() do
        if line ~= "" then
            table.insert(entries, {
                Text = line,
                Value = line,
                Actions = { run = "setsid monarch-menu --do snapshot " .. q(line) .. " >/dev/null 2>&1 &" },
            })
        end
    end
    h:close()
    return entries
end
