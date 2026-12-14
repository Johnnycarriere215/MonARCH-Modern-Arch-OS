// MonARCH volume control (Super+Alt+A, via bin/monarch-volume).
//   Up / Right  +5%     Down / Left  -5%     (Shift: 1%)
//   M mute   0-9 set 0-90%   Tab speakers <-> microphone
//   Esc, Enter or Super+Alt+A again: close. Closes itself after 4 s idle.
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Pipewire

ShellRoot {
    id: root

    property color bg: "#1f1f28"
    property color fg: "#dcd7ba"
    property color muted: "#727169"
    property color line: "#2a2a37"
    property color accent: "#c34043"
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
            if (c.selection_background) root.line = c.selection_background
            root.accent = c.bar_accent || c.accent || root.accent
        }
    }

    property bool mic: false
    readonly property var node: mic ? Pipewire.defaultAudioSource : Pipewire.defaultAudioSink
    readonly property real vol: node && node.audio ? node.audio.volume : 0
    readonly property bool isMuted: node && node.audio ? node.audio.muted : false
    PwObjectTracker { objects: [Pipewire.defaultAudioSink, Pipewire.defaultAudioSource] }

    function setVol(v) {
        if (!node || !node.audio) return
        node.audio.volume = Math.max(0, Math.min(1, Math.round(v * 100) / 100))
        if (node.audio.muted && v > 0) node.audio.muted = false
        idle.restart()
    }
    function close() { out.start() }

    IpcHandler { target: "volume"; function close(): void { root.close() } }
    Timer { id: idle; interval: 4000; running: true; onTriggered: root.close() }

    PanelWindow {
        id: win
        anchors.bottom: true
        margins.bottom: 90
        exclusionMode: ExclusionMode.Ignore
        implicitWidth: 420; implicitHeight: 132
        color: "transparent"
        WlrLayershell.namespace: "monarch-volume"
        WlrLayershell.layer: WlrLayer.Overlay
        WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

        Rectangle {
            id: card
            anchors.fill: parent
            radius: 20
            color: Qt.rgba(root.bg.r, root.bg.g, root.bg.b, 0.94)
            border.color: Qt.rgba(1, 1, 1, 0.08); border.width: 1
            opacity: 0; scale: 0.94
            Component.onCompleted: inAnim.start()
            ParallelAnimation {
                id: inAnim
                NumberAnimation { target: card; property: "opacity"; to: 1; duration: 140; easing.type: Easing.OutCubic }
                NumberAnimation { target: card; property: "scale"; to: 1; duration: 180; easing.type: Easing.OutBack }
            }
            SequentialAnimation {
                id: out
                ParallelAnimation {
                    NumberAnimation { target: card; property: "opacity"; to: 0; duration: 140 }
                    NumberAnimation { target: card; property: "scale"; to: 0.94; duration: 140 }
                }
                ScriptAction { script: Qt.quit() }
            }

            focus: true
            Keys.onPressed: event => {
                var step = (event.modifiers & Qt.ShiftModifier) ? 0.01 : 0.05
                var k = event.key
                if (k === Qt.Key_Up || k === Qt.Key_Right || k === Qt.Key_Plus || k === Qt.Key_Equal) root.setVol(root.vol + step)
                else if (k === Qt.Key_Down || k === Qt.Key_Left || k === Qt.Key_Minus) root.setVol(root.vol - step)
                else if (k === Qt.Key_M) { if (root.node && root.node.audio) root.node.audio.muted = !root.isMuted; idle.restart() }
                else if (k === Qt.Key_Tab || k === Qt.Key_Backtab) { root.mic = !root.mic; idle.restart() }
                else if (k >= Qt.Key_0 && k <= Qt.Key_9) root.setVol((k - Qt.Key_0) / 10)
                else if (k === Qt.Key_Escape || k === Qt.Key_Return || k === Qt.Key_Enter || k === Qt.Key_Q || k === Qt.Key_A) root.close()
                else return
                event.accepted = true
            }

            Column {
                anchors.fill: parent; anchors.margins: 20
                spacing: 12
                Row {
                    width: parent.width
                    spacing: 12
                    Text {
                        id: ico
                        font.family: "JetBrainsMono NF"; font.pixelSize: 26
                        color: root.isMuted ? root.muted : root.accent
                        text: root.mic ? (root.isMuted ? "󰍭" : "󰍬")
                                       : (root.isMuted ? "󰝟" : root.vol < 0.01 ? "󰕿" : root.vol < 0.5 ? "󰖀" : "󰕾")
                    }
                    Column {
                        width: parent.width - ico.width - pct.width - 24
                        anchors.verticalCenter: parent.verticalCenter
                        Text {
                            width: parent.width; elide: Text.ElideRight
                            text: root.mic ? "Microphone" : "Speakers"
                            color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 14; font.weight: Font.Bold
                        }
                        Text {
                            width: parent.width; elide: Text.ElideRight
                            text: root.node ? (root.node.description || root.node.nickname || root.node.name) : "No audio device"
                            color: root.muted; font.family: "JetBrainsMono NF"; font.pixelSize: 11
                        }
                    }
                    Text {
                        id: pct
                        anchors.verticalCenter: parent.verticalCenter
                        text: root.isMuted ? "muted" : Math.round(root.vol * 100) + "%"
                        color: root.isMuted ? root.muted : root.fg
                        font.family: "JetBrainsMono NF"; font.pixelSize: 22; font.weight: Font.Bold
                    }
                }
                Rectangle {   // the bar
                    width: parent.width; height: 10; radius: 5
                    color: root.line
                    Rectangle {
                        width: parent.width * Math.min(1, root.vol); height: parent.height; radius: 5
                        color: root.isMuted ? root.muted : root.accent
                        Behavior on width { NumberAnimation { duration: 110; easing.type: Easing.OutCubic } }
                    }
                    MouseArea {
                        anchors.fill: parent; anchors.margins: -8
                        onPressed: mouse => root.setVol(mouse.x / width)
                        onPositionChanged: mouse => { if (pressed) root.setVol(mouse.x / width) }
                    }
                }
                Text {
                    width: parent.width; horizontalAlignment: Text.AlignHCenter
                    text: "←→ / ↑↓ volume · ⇧ fine · M mute · Tab " + (root.mic ? "speakers" : "mic") + " · Esc close"
                    color: root.muted; font.family: "JetBrainsMono NF"; font.pixelSize: 10
                }
            }
        }
    }
}
