-- MonARCH — the launcher's app list (Super+Space).
-- Same apps as Walker's own list, plus a "delete" action: press Delete or
-- click "delete" at the bottom, confirm in the Are-you-sure dialog, and the
-- app is uninstalled. The work is done by bin/monarch-app.
Name = "monarchapps"
NamePretty = "Apps"
Icon = "applications-other"
Cache = false
SearchName = true
HideFromProviderlist = false
Description = "Applications, with uninstall"

local function q(s) return "'" .. s:gsub("'", "'\\''") .. "'" end

function GetEntries()
    local entries = {}
    local h = io.popen("monarch-app list 2>/dev/null")
    if not h then return entries end
    local ok, apps = pcall(jsonDecode, h:read("*a"))
    h:close()
    if not ok or type(apps) ~= "table" then return entries end
    for _, a in ipairs(apps) do
        table.insert(entries, {
            Text = a.name,
            Subtext = a.comment,
            Value = a.path,
            Icon = a.icon,
            Keywords = { a.keywords },
            Actions = {
                start = "monarch-app launch " .. q(a.path),
                delete = "monarch-app delete " .. q(a.path),
            },
        })
    end
    return entries
end
