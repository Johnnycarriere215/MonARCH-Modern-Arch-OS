-- GENERATED from bin/monarch-menu's sections — regenerate rather than edit.
-- MonARCH menu (Super+Alt+Space) on Walker's own menus: Left goes back,
-- Right / Enter opens, Esc closes (keys: config/walker/config.toml).
Name = "monarch"
NamePretty = "Menu"
Cache = false
FixedOrder = true
History = false
HideFromProviderlist = true
SearchName = false

function GetEntries()
    return {
        { Text = "󰀻  Apps", Actions = { run = "setsid walker >/dev/null 2>&1 &" } },
        { Text = "󰧑  Learn", SubMenu = "monarch-learn" },
        { Text = "󱓞  Trigger", SubMenu = "monarch-trigger" },
        { Text = "󱄄  Screensaver", SubMenu = "monarch-screensaver" },
        { Text = "󰒗  Share", SubMenu = "monarch-share" },
        { Text = "󰏘  Style", SubMenu = "monarch-style" },
        { Text = "󰒓  Setup", SubMenu = "monarch-setup" },
        { Text = "󰏗  Install", SubMenu = "monarch-install" },
        { Text = "󰆴  Remove", SubMenu = "monarch-remove" },
        { Text = "󰌌  Keybindings", SubMenu = "monarch-keys" },
        { Text = "󰚰  Update", SubMenu = "monarch-update" },
        { Text = "󰆓  Snapshots", SubMenu = "monarch-snapshot" },
        { Text = "󰋼  About", Actions = { run = "setsid monarch-menu about >/dev/null 2>&1 &" } },
        { Text = "󰐥  System", SubMenu = "monarch-power" },
    }
end
