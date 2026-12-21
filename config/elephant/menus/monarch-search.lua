-- MonARCH menu search: every item of every menu section, for typing in the
-- menu (Super+Alt+Space). The menu shows its sections while the search box is
-- empty; as soon as you type, Walker searches this list instead (provider set
-- "monarchmenu" in config/walker/config.toml). The small line under each
-- result says where it lives, e.g. "Menu › System".
--
-- The items come from bin/monarch-menu --search, so there is one source of truth.
-- Building that list takes a second or two, and this runs on every key press,
-- so it reads a cached copy (~/.cache/monarch/menu-search.tsv) instead. The
-- cache is rebuilt in the background after every menu choice and at most every
-- few minutes while you type; only the very first search ever waits for it.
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

local cache = (os.getenv("XDG_CACHE_HOME") or ((os.getenv("HOME") or "") .. "/.cache")) .. "/monarch/menu-search.tsv"
local lastRefresh = 0

function GetEntries()
    local entries = {}
    local h = io.open(cache, "r")
    if not h then
        os.execute("monarch-menu --search-cache >/dev/null 2>&1")   -- first time only
        h = io.open(cache, "r")
        lastRefresh = os.time()
    elseif os.time() - lastRefresh > 300 then
        os.execute("setsid monarch-menu --search-cache >/dev/null 2>&1 &")
        lastRefresh = os.time()
    end
    if not h then return entries end
    for line in h:lines() do
        local f = split(line)
        if #f >= 4 then
            local args = {}
            for i = 4, #f do table.insert(args, q(f[i])) end
            table.insert(entries, {
                Text = f[1],
                Subtext = (f[2]:gsub("^Menu › ", "")),   -- Walker already shows "Menu:" before it
                Value = f[2] .. " › " .. f[1],
                Actions = { run = "setsid monarch-menu --do " .. f[3] .. " " .. table.concat(args, " ") .. " >/dev/null 2>&1 &" },
            })
        end
    end
    h:close()
    return entries
end
