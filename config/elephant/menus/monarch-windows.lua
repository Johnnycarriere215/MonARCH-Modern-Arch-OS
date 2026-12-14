-- MonARCH — window switcher (Alt+Tab): every open window, most recent first.
-- Enter focuses it (switching workspace); "close" (ctrl w) closes it.
Name = "monarchwindows"
NamePretty = "Windows"
Icon = "preferences-system-windows"
Cache = false
SearchName = true
HideFromProviderlist = true
Description = "Open windows"

function GetEntries()
    local entries = {}
    local h = io.popen("hyprctl clients -j 2>/dev/null")
    if not h then return entries end
    local ok, clients = pcall(jsonDecode, h:read("*a"))
    h:close()
    if not ok or type(clients) ~= "table" then return entries end
    table.sort(clients, function(a, b) return (a.focusHistoryID or 99) < (b.focusHistoryID or 99) end)
    for _, c in ipairs(clients) do
        if c.mapped and c.title ~= "" then
            local ws = (c.workspace and c.workspace.name) or "?"
            if ws:match("^special") then ws = "scratchpad" end
            table.insert(entries, {
                Text = c.title,
                Subtext = c.class .. "  ·  workspace " .. ws,
                Value = c.address,
                Icon = string.lower(c.class),
                Actions = {
                    focus = "hyprctl dispatch 'hl.dsp.focus({window=\"address:" .. c.address .. "\"})'",
                    close = "hyprctl dispatch 'hl.dsp.window.close({window=\"address:" .. c.address .. "\"})'",
                },
            })
        end
    end
    return entries
end
