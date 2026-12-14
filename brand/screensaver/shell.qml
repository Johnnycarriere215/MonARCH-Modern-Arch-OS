// MonARCH screensavers (Quickshell), started by bin/monarch-screensaver.
//   MONARCH_SAVER=bleed  the logo bleeding live over a slowly rising tide of blood
//   MONARCH_SAVER=rain   crimson glyph rain; where it falls on the logo, the logo burns in
// Any key, click or real mouse movement ends it.
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland

ShellRoot {
    id: root
    readonly property string scene: Quickshell.env("MONARCH_SAVER") || "bleed"
    readonly property string assets: Quickshell.env("MONARCH_SAVER_ASSETS") || (Quickshell.env("HOME") + "/.local/share/monarch/lock")
    readonly property string logoPath: Quickshell.env("MONARCH_SAVER_LOGO") || ""

    readonly property color ink: "#08070a"
    readonly property color red: "#c8323f"
    readonly property color deep: "#7a1420"
    readonly property color bright: "#e5484d"

    // the ASCII logo, for the rain scene's burn-in mask
    property var logoLines: []
    FileView {
        path: root.logoPath
        blockLoading: true
        onLoaded: {
            var ls = text().split("\n").map(l => l.replace(/\s+$/, ""))
            while (ls.length && !ls[ls.length - 1].trim()) ls.pop()
            var left = Math.min.apply(null, ls.filter(l => l.trim()).map(l => l.length - l.replace(/^\s+/, "").length))
            root.logoLines = ls.map(l => l.substring(left))
        }
    }

    // one clock for every animation, 30 times a second (60 doubles the CPU for nothing)
    property real t: 0
    property double t0: Date.now()
    Timer { interval: 40; running: true; repeat: true; onTriggered: root.t = (Date.now() - root.t0) / 1000 }
    function beat(t) {
        var u = (t % 2.2) / 2.2 * 110
        function bump(v) { return (v < 0 || v > 1) ? 0 : Math.sin(v * Math.PI) }
        return Math.max(bump(u / 14), bump((u - 18) / 16) * 0.7)
    }

    property bool leaving: false
    function quit() { if (leaving) return; leaving = true; fadeOut.start() }
    NumberAnimation { id: fadeOut; target: root; property: "fadeIn"; to: 0; duration: 220; onFinished: Qt.quit() }
    property real fadeIn: 0
    NumberAnimation on fadeIn { to: 1; duration: 900; easing.type: Easing.OutCubic; running: true }
    property double started: Date.now()

    IpcHandler { target: "screensaver"; function stop(): void { root.quit() } }

    Variants {
        model: Quickshell.screens
        PanelWindow {
            id: win
            required property var modelData
            screen: modelData
            anchors { top: true; bottom: true; left: true; right: true }
            exclusionMode: ExclusionMode.Ignore
            color: "transparent"
            WlrLayershell.namespace: "monarch-screensaver"
            WlrLayershell.layer: WlrLayer.Overlay
            WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

            Item {
                id: stage
                anchors.fill: parent
                opacity: root.fadeIn
                focus: true
                Keys.onPressed: event => { event.accepted = true; root.quit() }

                Rectangle { anchors.fill: parent; color: root.ink }

                // ------------------------------------------------------- bleed
                Loader {
                    anchors.fill: parent
                    active: root.scene === "bleed"
                    sourceComponent: Item {
                        id: bleedScene
                        // slow breathing zoom
                        Rectangle {   // red heartbeat haze behind the logo
                            anchors.centerIn: logoB
                            width: parent.width * 1.2; height: parent.height * 0.9
                            radius: width / 2
                            gradient: Gradient {
                                orientation: Gradient.Vertical
                                GradientStop { position: 0.0; color: "transparent" }
                                GradientStop { position: 0.5; color: Qt.rgba(0.48, 0.08, 0.13, 0.10 + 0.08 * root.beat(root.t)) }
                                GradientStop { position: 1.0; color: "transparent" }
                            }
                        }
                        BloodLogo {
                            id: logoB
                            assets: root.assets
                            s: Math.min(1.15, bleedScene.width * 0.62 / 871, bleedScene.height * 0.62 / 540)
                            anchors.horizontalCenter: parent.horizontalCenter
                            y: bleedScene.height * 0.42 - height / 2 + Math.sin(root.t * 0.35) * 6
                            scale: 1 + 0.012 * Math.sin(root.t * 0.21)
                            t: root.t
                            beat: root.beat(root.t)
                            glowBase: 0.25
                        }
                        // embers
                        Repeater {
                            model: 40
                            Rectangle {
                                id: em
                                required property int index
                                property real seed: (index * 7919 % 1000) / 1000
                                width: 2 + seed * 4; height: width; radius: width / 2
                                color: index % 5 === 0 ? "#d9a54a" : root.bright
                                property real x0: bleedScene.width * ((index * 0.137 + seed * 0.31) % 1)
                                x: x0
                                SequentialAnimation on x {
                                    loops: Animation.Infinite
                                    NumberAnimation { to: em.x0 + 22; duration: 2600 + em.seed * 2000; easing.type: Easing.InOutSine }
                                    NumberAnimation { to: em.x0 - 22; duration: 2600 + em.seed * 2000; easing.type: Easing.InOutSine }
                                }
                                opacity: 0
                                SequentialAnimation on y {
                                    loops: Animation.Infinite
                                    PauseAnimation { duration: em.seed * 9000 }
                                    NumberAnimation { from: bleedScene.height + 10; to: bleedScene.height * 0.1; duration: 14000 + em.seed * 14000 }
                                }
                                SequentialAnimation on opacity {
                                    loops: Animation.Infinite
                                    PauseAnimation { duration: em.seed * 9000 }
                                    NumberAnimation { from: 0; to: 0.25 + em.seed * 0.5; duration: 3000 }
                                    NumberAnimation { to: 0; duration: 11000 + em.seed * 14000 }
                                }
                            }
                        }
                        // the tide: rises over four minutes, then rolls there. Two wave
                        // tiles scrolled by the GPU (no per-frame drawing).
                        Item {
                            id: tide
                            anchors.fill: parent
                            property real level: 0.06
                            NumberAnimation on level { to: 0.23; duration: 240000; easing.type: Easing.OutSine }
                            readonly property real crest: height * (1 - level)
                            Repeater {
                                model: [ { src: "wave-back.png", dur: 17000, dy: -14, bob: 0.9 },
                                         { src: "wave-front.png", dur: 11000, dy: 0, bob: 1.3 } ]
                                Item {
                                    id: layer
                                    required property var modelData
                                    width: tide.width; height: tide.height
                                    clip: true
                                    Image {
                                        source: "file://" + root.assets + "/" + layer.modelData.src
                                        fillMode: Image.Tile
                                        width: tide.width + 600; height: 180
                                        y: tide.crest - 30 + layer.modelData.dy + Math.sin(root.t * layer.modelData.bob) * 5
                                        NumberAnimation on x { from: 0; to: -600; duration: layer.modelData.dur; loops: Animation.Infinite; running: true }
                                    }
                                    Rectangle {   // solid blood below the tile
                                        y: tide.crest - 30 + layer.modelData.dy + 179 + Math.sin(root.t * layer.modelData.bob) * 5
                                        width: tide.width; height: Math.max(0, tide.height - y)
                                        color: layer.modelData.src === "wave-back.png" ? "#3c0810" : "#1e040a"
                                    }
                                }
                            }
                        }
                        Rectangle {   // vignette
                            anchors.fill: parent
                            gradient: Gradient {
                                GradientStop { position: 0.0; color: Qt.rgba(0, 0, 0, 0.55) }
                                GradientStop { position: 0.35; color: "transparent" }
                                GradientStop { position: 0.8; color: "transparent" }
                                GradientStop { position: 1.0; color: Qt.rgba(0, 0, 0, 0.35) }
                            }
                        }
                    }
                }

                // ------------------------------------------------------- rain
                Loader {
                    anchors.fill: parent
                    active: root.scene === "rain"
                    sourceComponent: Item {
                        id: rainScene
                        readonly property int cw: 13
                        readonly property int ch: 22
                        readonly property int trail: 12
                        readonly property string glyphs: "MONARCH0123456789#$%&*+=<>/\\|{}[]▓▒░█▀▄"
                        property int cols: Math.floor(width / cw)
                        property int rows: Math.floor(height / ch)
                        property var mask: ({})
                        property var lit: ({})
                        property bool dirty: false
                        function glyph() { return glyphs[Math.floor(Math.random() * glyphs.length)] }
                        function strip(n) { var o = []; for (var i = 0; i < n; i++) o.push(glyph()); return o.join("\n") }
                        function setupMask() {
                            var m = {}, L = root.logoLines, lw = 0
                            for (var i = 0; i < L.length; i++) lw = Math.max(lw, L[i].length)
                            var ox = Math.floor((cols - lw) / 2), oy = Math.floor(rows * 0.42 - L.length / 2)
                            for (var r = 0; r < L.length; r++)
                                for (var x = 0; x < L[r].length; x++)
                                    if (L[r][x] !== " ") m[(oy + r) * 10000 + ox + x] = L[r][x]
                            mask = m; lit = ({}); dirty = true
                        }
                        onColsChanged: setupMask()
                        onRowsChanged: setupMask()
                        Connections { target: root; function onLogoLinesChanged() { rainScene.setupMask() } }

                        // the logo, burned in where the rain has passed (redrawn only when it grows)
                        Canvas {
                            id: burn
                            anchors.fill: parent
                            renderTarget: Canvas.FramebufferObject
                            opacity: 0.7 + 0.3 * root.beat(root.t)
                            onPaint: {
                                var g = getContext("2d"); g.clearRect(0, 0, width, height)
                                g.font = "bold 17px 'JetBrainsMono NF'"; g.textBaseline = "top"; g.fillStyle = "#c8323f"
                                var lit = rainScene.lit, mask = rainScene.mask, cw = rainScene.cw, ch = rainScene.ch
                                for (var k in lit) g.fillText(mask[k], (k % 10000) * cw, Math.floor(k / 10000) * ch)
                            }
                        }

                        // the rain: one sliding strip per column, moved by the GPU
                        Repeater {
                            id: strips
                            model: rainScene.cols
                            Item {
                                id: col
                                required property int index
                                property real speed: 7 + Math.random() * 12          // rows per second
                                property double startAt: Date.now() + Math.random() * 6000
                                readonly property real span: rainScene.height + height
                                readonly property int dur: Math.round(span / (speed * rainScene.ch) * 1000)
                                property int lastRow: -999
                                x: index * rainScene.cw; y: -height
                                width: rainScene.cw; height: (rainScene.trail + 1) * rainScene.ch
                                Text {   // tail
                                    y: 0; width: parent.width
                                    lineHeightMode: Text.FixedHeight; lineHeight: rainScene.ch
                                    font.family: "JetBrainsMono NF"; font.pixelSize: 17; font.bold: true
                                    color: "#5a0f1a"; text: rainScene.strip(rainScene.trail - 4)
                                }
                                Text {   // body
                                    id: mid
                                    y: (rainScene.trail - 4) * rainScene.ch; width: parent.width
                                    lineHeightMode: Text.FixedHeight; lineHeight: rainScene.ch
                                    font.family: "JetBrainsMono NF"; font.pixelSize: 17; font.bold: true
                                    color: "#c8323f"; text: rainScene.strip(4)
                                }
                                Text {   // head
                                    id: head
                                    y: rainScene.trail * rainScene.ch; width: parent.width
                                    font.family: "JetBrainsMono NF"; font.pixelSize: 17; font.bold: true
                                    color: "#ffd6d6"; text: rainScene.glyph()
                                }
                                YAnimator on y {
                                    id: fall
                                    from: -col.height; to: rainScene.height
                                    duration: col.dur; loops: Animation.Infinite; running: false
                                }
                                Timer { interval: Math.max(1, col.startAt - Date.now()); running: true; onTriggered: fall.start() }
                                function headRow(now) {
                                    if (now < startAt) return -999
                                    var y0 = -height + ((now - startAt) % dur) / dur * span
                                    return Math.floor((y0 + height - rainScene.ch) / rainScene.ch)
                                }
                                function flicker() { head.text = rainScene.glyph(); if (Math.random() < 0.3) mid.text = rainScene.strip(4) }
                            }
                        }
                        // ~8 times a second: flicker some glyphs and burn the logo where heads passed
                        Timer {
                            interval: 120; running: true; repeat: true
                            onTriggered: {
                                var now = Date.now(), mask = rainScene.mask, lit = rainScene.lit, added = false
                                for (var c = 0; c < strips.count; c++) {
                                    var it = strips.itemAt(c); if (!it) continue
                                    if (Math.random() < 0.35) it.flicker()
                                    var r = it.headRow(now)
                                    if (r < -900) continue
                                    var from = (it.lastRow > r || it.lastRow < -900) ? r - 1 : it.lastRow
                                    for (var rr = from; rr <= r; rr++) {
                                        var key = rr * 10000 + c
                                        if (mask[key] !== undefined && lit[key] === undefined) { lit[key] = 1; added = true }
                                    }
                                    it.lastRow = r
                                }
                                if (added || rainScene.dirty) { rainScene.dirty = false; burn.requestPaint() }
                            }
                        }
                    }
                }

                // input ends it (moving the mouse a few pixels counts; the first event doesn't)
                MouseArea {
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.BlankCursor
                    property real sx: -1
                    property real sy: -1
                    onPositionChanged: mouse => {
                        if (sx < 0 || Date.now() - root.started < 1200) { sx = mouse.x; sy = mouse.y; return }
                        if (Math.abs(mouse.x - sx) + Math.abs(mouse.y - sy) > 12) root.quit()
                    }
                    onPressed: root.quit()
                    onWheel: root.quit()
                }
            }
        }
    }
}
