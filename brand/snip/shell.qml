// MonARCH Snip: a Snipping-Tool-style screenshot overlay (Super+Shift+S).
// Started by bin/monarch-snip, which freezes every screen to a PNG first; this
// shows those frozen frames, lets you pick a region / window / screen, then
// hands the geometry back to `monarch-snip --finish` and quits.
// Colours come from the active theme (~/.config/omarchy/current/theme/colors.toml).
import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Io
import Quickshell.Wayland

ShellRoot {
    id: root
    readonly property string dir: Quickshell.env("MONARCH_SNIP_DIR") || ""
    readonly property string assets: Quickshell.env("MONARCH_SNIP_ASSETS") || ""
    property string mode: Quickshell.env("MONARCH_SNIP_MODE") || "rect"     // rect | window | screen
    property int delay: 0
    readonly property var delays: [0, 3, 5, 10]
    property bool done: false

    // ---- theme -------------------------------------------------------------
    property color bg: "#1f1f28"
    property color bgAlt: "#17171e"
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
            if (c.dark_background) root.bgAlt = c.dark_background
            if (c.foreground) root.fg = c.foreground
            if (c.dark_foreground) root.muted = c.dark_foreground
            if (c.muted) root.line = c.muted
            root.accent = c.bright_yellow || c.yellow || c.accent || root.accent
            if (c.red) root.hot = c.red
        }
    }

    // Visible windows (global logical coords), written by monarch-snip.
    property var windows: []
    FileView {
        path: root.dir + "/windows.json"
        blockLoading: true
        onLoaded: { try { root.windows = JSON.parse(text()) } catch (e) { root.windows = [] } }
    }

    function cancel() { Qt.quit() }
    function finish(screenName, x, y, w, h) {
        if (done || w < 2 || h < 2) return
        done = true
        Quickshell.execDetached(["monarch-snip", "--finish", root.dir, screenName,
                                 String(Math.round(x)), String(Math.round(y)),
                                 String(Math.round(w)), String(Math.round(h))])
        quitTimer.start()
    }
    function restartWithDelay() {
        done = true
        Quickshell.execDetached(["monarch-snip", "--mode", root.mode, "--delay", String(root.delay)])
        Qt.quit()
    }
    Timer { id: quitTimer; interval: 220; onTriggered: Qt.quit() }

    Variants {
        model: Quickshell.screens
        PanelWindow {
            id: win
            required property var modelData
            screen: modelData
            anchors { top: true; bottom: true; left: true; right: true }
            exclusionMode: ExclusionMode.Ignore
            WlrLayershell.layer: WlrLayer.Overlay
            WlrLayershell.namespace: "monarch-snip"
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
            color: "black"

            readonly property real sx: modelData.x
            readonly property real sy: modelData.y
            readonly property real dpr: Number(Quickshell.env("MONARCH_SNIP_SCALE_" + modelData.name.replace(/[^A-Za-z0-9]/g, "_")) || 1)

            // selection in this screen's logical coords
            property bool dragging: false
            property real ax: 0; property real ay: 0
            property real bx: 0; property real by: 0
            property var hoverWin: null
            // Windows mostly on this screen, front-most first (for Tab / arrows)
            function myWindows() {
                var out = []
                for (var i = 0; i < root.windows.length; i++) {
                    var w = root.windows[i], cx = w.x + w.w / 2, cy = w.y + w.h / 2
                    if (cx >= sx && cx < sx + width && cy >= sy && cy < sy + height) out.push(w)
                }
                return out
            }
            function stepWindow(back) {
                var mine = myWindows()
                if (!mine.length) return
                var i = mine.indexOf(hoverWin)
                hoverWin = mine[i < 0 ? 0 : (i + (back ? mine.length - 1 : 1)) % mine.length]
            }
            readonly property rect sel: {
                if (root.mode === "window" && hoverWin)
                    return Qt.rect(Math.max(0, hoverWin.x - sx), Math.max(0, hoverWin.y - sy),
                                   Math.min(width, hoverWin.x - sx + hoverWin.w) - Math.max(0, hoverWin.x - sx),
                                   Math.min(height, hoverWin.y - sy + hoverWin.h) - Math.max(0, hoverWin.y - sy))
                if (root.mode === "screen" && mouse.containsMouse) return Qt.rect(0, 0, width, height)
                if (root.mode === "rect" && (dragging || (bx !== ax && by !== ay)))
                    return Qt.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay))
                return Qt.rect(0, 0, 0, 0)
            }
            readonly property bool hasSel: sel.width > 0 && sel.height > 0

            Image {
                anchors.fill: parent
                source: root.dir ? "file://" + root.dir + "/" + win.modelData.name + ".png" : ""
                fillMode: Image.Stretch
                smooth: true
                cache: false
            }

            // ---- dim everything outside the selection --------------------------
            readonly property color dim: Qt.rgba(0.04, 0.03, 0.05, 0.55)
            Item {
                anchors.fill: parent
                opacity: 0
                Component.onCompleted: opacity = 1
                Behavior on opacity { NumberAnimation { duration: 140; easing.type: Easing.OutCubic } }
                Rectangle { color: win.dim; x: 0; y: 0; width: parent.width; height: win.hasSel ? win.sel.y : parent.height }
                Rectangle { visible: win.hasSel; color: win.dim; x: 0; y: win.sel.y + win.sel.height; width: parent.width; height: parent.height - y }
                Rectangle { visible: win.hasSel; color: win.dim; x: 0; y: win.sel.y; width: win.sel.x; height: win.sel.height }
                Rectangle { visible: win.hasSel; color: win.dim; x: win.sel.x + win.sel.width; y: win.sel.y; width: parent.width - x; height: win.sel.height }
            }

            // crosshair guides (rectangle mode, before dragging)
            Rectangle { visible: root.mode === "rect" && !win.dragging && mouse.containsMouse; x: 0; y: Math.round(mouse.mouseY); width: parent.width; height: 1; color: root.accent; opacity: 0.35 }
            Rectangle { visible: root.mode === "rect" && !win.dragging && mouse.containsMouse; y: 0; x: Math.round(mouse.mouseX); height: parent.height; width: 1; color: root.accent; opacity: 0.35 }

            // ---- selection frame -------------------------------------------------
            Rectangle {
                visible: win.hasSel
                x: win.sel.x - 1; y: win.sel.y - 1; width: win.sel.width + 2; height: win.sel.height + 2
                color: "transparent"; border.color: root.accent; border.width: 2
                radius: root.mode === "window" ? 10 : 0
                Behavior on x { enabled: root.mode === "window"; NumberAnimation { duration: 90; easing.type: Easing.OutCubic } }
                Behavior on y { enabled: root.mode === "window"; NumberAnimation { duration: 90; easing.type: Easing.OutCubic } }
                Behavior on width { enabled: root.mode === "window"; NumberAnimation { duration: 90; easing.type: Easing.OutCubic } }
                Behavior on height { enabled: root.mode === "window"; NumberAnimation { duration: 90; easing.type: Easing.OutCubic } }
                Repeater {
                    model: root.mode === "rect" ? 4 : 0
                    Rectangle {
                        required property int index
                        width: 9; height: 9; radius: 2; color: root.accent
                        x: (index % 2 === 0 ? 0 : parent.width) - 4.5
                        y: (index < 2 ? 0 : parent.height) - 4.5
                    }
                }
            }
            // size readout (physical pixels, what you will get)
            Rectangle {
                visible: win.hasSel
                readonly property bool above: win.sel.y > 34
                x: Math.min(win.sel.x, win.width - width - 8)
                y: above ? win.sel.y - height - 8 : win.sel.y + 8
                width: sizeText.implicitWidth + 18; height: 24; radius: 12
                color: Qt.rgba(root.bg.r, root.bg.g, root.bg.b, 0.92); border.color: root.line; border.width: 1
                Text {
                    id: sizeText; anchors.centerIn: parent
                    text: Math.round(win.sel.width * win.dpr) + " × " + Math.round(win.sel.height * win.dpr)
                          + (root.mode === "window" && win.hoverWin ? "   " + win.hoverWin.title : "")
                    color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 12
                    elide: Text.ElideRight; width: Math.min(implicitWidth, 420)
                }
            }

            MouseArea {
                id: mouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: root.mode === "rect" ? Qt.CrossCursor : Qt.PointingHandCursor
                onPositionChanged: (m) => {
                    if (win.dragging) { win.bx = m.x; win.by = m.y }
                    if (root.mode === "window") {
                        var gx = m.x + win.sx, gy = m.y + win.sy, hit = null
                        for (var i = 0; i < root.windows.length; i++) {
                            var w = root.windows[i]
                            if (gx >= w.x && gx < w.x + w.w && gy >= w.y && gy < w.y + w.h) { hit = w; break }
                        }
                        win.hoverWin = hit
                    }
                }
                onPressed: (m) => {
                    if (root.mode === "rect") { win.dragging = true; win.ax = win.bx = m.x; win.ay = win.by = m.y }
                }
                onReleased: (m) => {
                    if (root.mode === "rect") {
                        win.dragging = false
                        if (Math.abs(win.bx - win.ax) > 3 && Math.abs(win.by - win.ay) > 3)
                            root.finish(win.modelData.name, win.sel.x, win.sel.y, win.sel.width, win.sel.height)
                    } else if (root.mode === "window" && win.hoverWin) {
                        root.finish(win.modelData.name, win.sel.x, win.sel.y, win.sel.width, win.sel.height)
                    } else if (root.mode === "screen") {
                        root.finish(win.modelData.name, 0, 0, win.width, win.height)
                    }
                }
            }

            // ---- shutter flash -------------------------------------------------
            Rectangle { anchors.fill: parent; color: "white"; opacity: root.done ? 0.0 : 0.0
                SequentialAnimation on opacity { running: root.done
                    NumberAnimation { to: 0.35; duration: 60 } NumberAnimation { to: 0; duration: 150 } } }

            // ---- keyboard ----------------------------------------------------------
            Item {
                anchors.fill: parent
                focus: true
                Keys.onPressed: (e) => {
                    if (e.key === Qt.Key_Escape) root.cancel()
                    else if (e.key === Qt.Key_R) root.mode = "rect"
                    else if (e.key === Qt.Key_W) { root.mode = "window"; if (!win.hoverWin) win.stepWindow(false) }
                    else if (root.mode === "window" && (e.key === Qt.Key_Tab || e.key === Qt.Key_Right || e.key === Qt.Key_Down))
                        win.stepWindow(false)
                    else if (root.mode === "window" && (e.key === Qt.Key_Backtab || e.key === Qt.Key_Left || e.key === Qt.Key_Up))
                        win.stepWindow(true)
                    else if (e.key === Qt.Key_F) root.mode = "screen"
                    else if (e.key === Qt.Key_D) root.delay = root.delays[(root.delays.indexOf(root.delay) + 1) % root.delays.length]
                    else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) {
                        if (root.delay > 0) root.restartWithDelay()
                        else if (root.mode === "window" && win.hoverWin)
                            root.finish(win.modelData.name, win.sel.x, win.sel.y, win.sel.width, win.sel.height)
                        else root.finish(win.modelData.name, 0, 0, win.width, win.height)
                    }
                    e.accepted = true
                }
            }

            // ---- toolbar (only on the focused / first screen) ---------------------
            Rectangle {
                id: bar
                visible: win.modelData === Quickshell.screens[0]
                anchors.horizontalCenter: parent.horizontalCenter
                y: 18
                width: barRow.implicitWidth + 20; height: 48; radius: 16
                color: Qt.rgba(root.bg.r, root.bg.g, root.bg.b, 0.96)
                border.color: root.line; border.width: 1
                opacity: 0; scale: 0.96
                Component.onCompleted: { opacity = 1; scale = 1 }
                Behavior on opacity { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
                Behavior on scale { NumberAnimation { duration: 220; easing.type: Easing.OutCubic } }
                // swallow clicks so they do not snip
                MouseArea { anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.ArrowCursor }

                Row {
                    id: barRow
                    anchors.centerIn: parent
                    spacing: 6

                    // brand
                    Row {
                        spacing: 8; anchors.verticalCenter: parent.verticalCenter
                        leftPadding: 6; rightPadding: 6
                        Item {
                            width: 22; height: 18; anchors.verticalCenter: parent.verticalCenter
                            Image { id: crown; anchors.fill: parent; source: root.assets ? "file://" + root.assets + "/crown.png" : ""; visible: false; smooth: true; mipmap: true }
                            MultiEffect { anchors.fill: crown; source: crown; colorization: 1.0; colorizationColor: root.accent }
                        }
                        Text { text: "MonARCH"; color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 14; font.weight: Font.ExtraBold; anchors.verticalCenter: parent.verticalCenter }
                        Text { text: "Snip"; color: root.muted; font.family: "JetBrainsMono NF"; font.pixelSize: 14; anchors.verticalCenter: parent.verticalCenter }
                    }
                    Rectangle { width: 1; height: 26; color: root.line; anchors.verticalCenter: parent.verticalCenter }

                    Repeater {
                        model: [ { id: "rect", icon: "\u{f0a6d}", label: "Rectangle", key: "R" },
                                 { id: "window", icon: "\u{f05b2}", label: "Window", key: "W" },
                                 { id: "screen", icon: "\u{f0379}", label: "Full screen", key: "F" } ]
                        Rectangle {
                            required property var modelData
                            readonly property bool on: root.mode === modelData.id
                            anchors.verticalCenter: parent.verticalCenter
                            width: btnRow.implicitWidth + 22; height: 34; radius: 11
                            color: on ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.18)
                                      : (ma.containsMouse ? Qt.rgba(root.fg.r, root.fg.g, root.fg.b, 0.07) : "transparent")
                            border.color: on ? root.accent : "transparent"; border.width: 1
                            Behavior on color { ColorAnimation { duration: 120 } }
                            Row {
                                id: btnRow; anchors.centerIn: parent; spacing: 7
                                Text { text: modelData.icon; color: on ? root.accent : root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 16; anchors.verticalCenter: parent.verticalCenter }
                                Text { text: modelData.label; color: on ? root.accent : root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 13; anchors.verticalCenter: parent.verticalCenter }
                            }
                            MouseArea { id: ma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.mode = modelData.id }
                        }
                    }
                    Rectangle { width: 1; height: 26; color: root.line; anchors.verticalCenter: parent.verticalCenter }

                    Rectangle {   // delay
                        anchors.verticalCenter: parent.verticalCenter
                        width: dRow.implicitWidth + 22; height: 34; radius: 11
                        color: dma.containsMouse ? Qt.rgba(root.fg.r, root.fg.g, root.fg.b, 0.07) : "transparent"
                        Row { id: dRow; anchors.centerIn: parent; spacing: 7
                            Text { text: "\u{f051b}"; color: root.delay ? root.accent : root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 16; anchors.verticalCenter: parent.verticalCenter }
                            Text { text: root.delay ? root.delay + " s delay" : "No delay"; color: root.delay ? root.accent : root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 13; anchors.verticalCenter: parent.verticalCenter }
                        }
                        MouseArea { id: dma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor
                            onClicked: root.delay = root.delays[(root.delays.indexOf(root.delay) + 1) % root.delays.length] }
                    }
                    Rectangle {   // start delayed snip
                        visible: root.delay > 0
                        anchors.verticalCenter: parent.verticalCenter
                        width: goT.implicitWidth + 22; height: 34; radius: 11
                        color: root.accent
                        Text { id: goT; anchors.centerIn: parent; text: "Start"; color: root.bg; font.family: "JetBrainsMono NF"; font.pixelSize: 13; font.weight: Font.Bold }
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.restartWithDelay() }
                    }
                    Rectangle {   // close
                        anchors.verticalCenter: parent.verticalCenter
                        width: 34; height: 34; radius: 11
                        color: cma.containsMouse ? Qt.rgba(root.hot.r, root.hot.g, root.hot.b, 0.85) : "transparent"
                        Text { anchors.centerIn: parent; text: "\u{f0156}"; color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 16 }
                        MouseArea { id: cma; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.cancel() }
                    }
                }
            }
            // hint
            Rectangle {
                visible: bar.visible
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.bottom: parent.bottom; anchors.bottomMargin: 26
                width: hint.implicitWidth + 28; height: 30; radius: 15
                color: Qt.rgba(root.bg.r, root.bg.g, root.bg.b, 0.88); border.color: root.line; border.width: 1
                Text {
                    id: hint; anchors.centerIn: parent
                    color: root.muted; font.family: "JetBrainsMono NF"; font.pixelSize: 12
                    text: root.mode === "window"
                          ? "Click a window, or Tab / arrows to pick one and Enter   ·   R W F modes   ·   D delay   ·   Esc cancel"
                          : (root.mode === "rect" ? "Drag to snip" : "Click to snip the screen")
                            + "   ·   R W F modes (W: windows by keyboard)   ·   D delay   ·   Enter full screen   ·   Esc cancel"
                }
            }
        }
    }
}
