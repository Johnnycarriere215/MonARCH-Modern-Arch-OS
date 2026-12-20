-- MonARCH menu search: every item of every menu section, for typing in the
-- menu (Super+Alt+Space). The menu shows its sections while the search box is
-- empty; as soon as you type, Walker searches this list instead (provider set
-- "monarchmenu" in config/walker/config.toml). The small line under each
-- result says where it lives, e.g. "Menu › System".
--
-- The items come from bin/monarch-menu --search, so there is one source of truth.
Name = "monarch-search"
NamePretty = "Menu"
Cache = false
FixedOrder = false
History = true
HideFromProviderlist = true
SearchName = false

-- shell-quote one argument
local function q(s) return "'" .. s:gsub("'", "'\\''") .. "'" end

local function split(line)
    local t = {}
    for field in (line .. "\t"):gmatch("([^\t]*)\t") do table.insert(t, field) end
    return t
end

function GetEntries()
    local entries = {}
    local h = io.popen("monarch-menu --search 2>/dev/null")
    if not h then return entries end
    for line in h:lines() do
        local f = split(line)
        if #f >= 4 then
            local args = {}
            for i = 4, #f do table.insert(args, q(f[i])) end
            table.insert(entries, {
                Text = f[1],
                Subtext = f[2],
                Value = f[2] .. " › " .. f[1],
                Actions = { run = "setsid monarch-menu --do " .. f[3] .. " " .. table.concat(args, " ") .. " >/dev/null 2>&1 &" },
            })
        end
    end
    h:close()
    return entries
end
