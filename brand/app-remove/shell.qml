// MonARCH "Are you sure?" dialog: uninstalling an app from the launcher, and
// (with MONARCH_CONFIRM_*) any other yes/no, such as deleting a theme.
// Opened by `monarch-app delete <desktop>`; only the Uninstall button runs
// `monarch-app remove`. Esc, Cancel or a click outside closes it untouched.
// Keyboard: Left / Right / Tab pick a button (Cancel first), Enter presses it.
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland

ShellRoot {
    id: root
    readonly property string appPath: Quickshell.env("MONARCH_APP_PATH") || ""
    readonly property string appName: Quickshell.env("MONARCH_APP_NAME") || "this app"
    readonly property string appIcon: Quickshell.env("MONARCH_APP_ICON") || ""
    readonly property string appKind: Quickshell.env("MONARCH_APP_KIND") || ""
    readonly property string detail: Quickshell.env("MONARCH_APP_DETAIL") || ""
    readonly property string blocked: Quickshell.env("MONARCH_APP_BLOCKED") || ""
    // Any other "Are you sure?" (deleting a theme, ...) sets these instead:
    // a question, the red button's label and the command it runs (JSON list).
    readonly property string askTitle: Quickshell.env("MONARCH_CONFIRM_TITLE") || ""
    readonly property string okLabel: Quickshell.env("MONARCH_CONFIRM_BUTTON") || "Uninstall"
    readonly property string okCmd: Quickshell.env("MONARCH_CONFIRM_CMD") || ""

    property color bg: "#1f1f28"
    property color fg: "#dcd7ba"
    property color muted: "#727169"
    property color line: "#54546d"
    property color accent: "#e6c384"
    property color hot: "#c34043"
    FileView {
        path: Quickshell.env("HOME") + "/.config/omarchy/current/theme/colors.toml"
        blockLoading: true
        onLoaded: {
            var c = {}
            text().split("\n").forEach(function (l) {
                var m = l.match(/^\s*([a-z_0-9]+)\s*=\s*"(#[0-9a-fA-F]{6})/)
                if (m) c[m[1]] = m[2]
            })
            if (c.background) root.bg = c.background
            if (c.foreground) root.fg = c.foreground
            if (c.dark_foreground) root.muted = c.dark_foreground
            if (c.muted) root.line = c.muted
            root.accent = c.bright_yellow || c.yellow || root.accent
            if (c.red) root.hot = c.red
        }
    }

    // 0 = Cancel, 1 = Uninstall: the button Enter presses
    property int sel: 0

    function confirm() {
        Quickshell.execDetached(root.okCmd !== "" ? JSON.parse(root.okCmd) : ["monarch-app", "remove", root.appPath])
        Qt.quit()
    }

    PanelWindow {
        id: win
        anchors { top: true; bottom: true; left: true; right: true }
        exclusionMode: ExclusionMode.Ignore
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.namespace: "monarch-confirm"
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
        color: Qt.rgba(0, 0, 0, 0.45)

        MouseArea { anchors.fill: parent; onClicked: Qt.quit() }

        Rectangle {
            id: card
            anchors.centerIn: parent
            width: 440
            height: col.implicitHeight + 48
            radius: 18
            color: root.bg
            border.color: root.line; border.width: 1
            scale: 0.94; opacity: 0
            Component.onCompleted: { scale = 1; opacity = 1 }
            Behavior on scale { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
            Behavior on opacity { NumberAnimation { duration: 140 } }
            MouseArea { anchors.fill: parent }   // clicks on the card do not close it

            Item {
                anchors.fill: parent
                focus: true
                Keys.onPressed: (e) => {
                    if (e.key === Qt.Key_Escape) Qt.quit()
                    else if (!root.blocked && (e.key === Qt.Key_Left || e.key === Qt.Key_Right
                             || e.key === Qt.Key_Tab || e.key === Qt.Key_Backtab))
                        root.sel = 1 - root.sel
                    else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) {
                        if (root.sel === 1 && !root.blocked) root.confirm(); else Qt.quit()
                    }
                    e.accepted = true
                }
            }

            Column {
                id: col
                anchors { left: parent.left; right: parent.right; top: parent.top; margins: 24 }
                spacing: 14

                Row {
                    spacing: 14
                    Image {
                        width: 48; height: 48
                        sourceSize: Qt.size(96, 96)
                        fillMode: Image.PreserveAspectCrop   // a theme's wallpaper, not just square icons
                        source: root.appIcon === "" ? "" :
                                root.appIcon.startsWith("/") ? "file://" + root.appIcon :
                                Quickshell.iconPath(root.appIcon, "application-x-executable")
                    }
                    Column {
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 3
                        Text { text: root.askTitle !== "" ? root.askTitle : root.blocked ? "Can't uninstall " + root.appName : "Uninstall " + root.appName + "?"
                               color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 17; font.weight: Font.Bold
                               width: 320; elide: Text.ElideRight }
                        Text { text: root.appKind; color: root.muted; font.family: "JetBrainsMono NF"; font.pixelSize: 12 }
                    }
                }
                Text {
                    width: parent.width
                    wrapMode: Text.WordWrap
                    text: root.blocked || root.detail
                    color: root.blocked ? root.accent : root.fg
                    font.family: "JetBrainsMono NF"; font.pixelSize: 13
                }
                Text {
                    text: root.blocked ? "Enter or Esc closes" : "← → choose   ·   Enter   ·   Esc cancels"
                    color: root.muted; font.family: "JetBrainsMono NF"; font.pixelSize: 11
                }
                Row {
                    anchors.right: parent.right
                    spacing: 10
                    Rectangle {
                        width: cancelT.implicitWidth + 32; height: 36; radius: 11
                        color: cma.containsMouse || root.sel === 0 ? Qt.rgba(root.fg.r, root.fg.g, root.fg.b, 0.10) : "transparent"
                        border.color: root.sel === 0 ? root.accent : root.line; border.width: root.sel === 0 ? 2 : 1
                        Text { id: cancelT; anchors.centerIn: parent; text: root.blocked ? "Close" : "Cancel"
                               color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 13 }
                        MouseArea { id: cma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: Qt.quit(); onEntered: root.sel = 0 }
                    }
                    Rectangle {
                        visible: !root.blocked
                        width: okT.implicitWidth + 32; height: 36; radius: 11
                        color: oma.containsMouse || root.sel === 1 ? Qt.lighter(root.hot, 1.15) : root.hot
                        border.color: root.sel === 1 ? root.accent : "transparent"; border.width: 2
                        Text { id: okT; anchors.centerIn: parent; text: root.okLabel
                               color: "white"; font.family: "JetBrainsMono NF"; font.pixelSize: 13; font.weight: Font.Bold }
                        MouseArea { id: oma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.confirm(); onEntered: root.sel = 1 }
                    }
                }
            }
        }
    }
}
