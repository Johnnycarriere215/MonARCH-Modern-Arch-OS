// MonARCH login screen: a Quickshell greeter for greetd, run inside cage by
// /usr/local/bin/monarch-greeter (installed by monarch-brand-login).
//
// It picks up where the boot splash leaves off: the same bloody MONARCH, bled
// out, still dripping, its glow beating; crimson smoke drifts behind it and
// embers rise. Glass card with your initial, name and password. A wrong
// password shakes the card and flashes red; the right one flares the logo and
// fades to black into Hyprland.
//
// Assets (from brand/plymouth/build.sh, copied by monarch-brand-login):
// body.png, drip.png, glow.png, stream.png, bleed.json, background.jpg, and
// BloodLogo.qml (shared with the lock screen and screensaver).
import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Io
import Quickshell.Services.Greetd

ShellRoot {
    id: root

    readonly property string assets: Quickshell.env("MONARCH_GREETER_ASSETS") || Qt.resolvedUrl(".").toString().replace("file://", "")
    readonly property string defaultUser: Quickshell.env("MONARCH_GREETER_USER") || ""
    readonly property string sessionCmd: Quickshell.env("MONARCH_GREETER_CMD") || "start-hyprland"
    readonly property string sessionName: Quickshell.env("MONARCH_GREETER_SESSION") || "Hyprland"
    // Laptop or server mode (monarch server). Starts on the saved default;
    // click the session name (or F2) to switch for this login.
    FileView { id: savedProfile; path: "/var/lib/monarch/profile"; blockLoading: true }
    property bool serverMode: savedProfile.text().trim() === "server"

    // MonARCH theme
    readonly property color ink0:    "#08070a"
    readonly property color ink:     "#0e0c10"
    readonly property color surface: "#1d1820"
    readonly property color overlay: "#2a2230"
    readonly property color fg:      "#e8e0d4"
    readonly property color dim:     "#8a7f86"
    readonly property color faint:   "#5a4f5e"
    readonly property color blood:   "#c8323f"
    readonly property color bright:  "#e5484d"
    readonly property color deep:    "#7a1420"
    readonly property color gold:    "#d9a54a"

    property string status: ""
    property bool busy: false
    property bool failed: false

    // The watchdog in monarch-greeter waits for this before trusting us.
    IpcHandler { target: "greeter"; function ping(): string { return "pong" } }

    function login() {
        if (busy) return
        if (userField.text === "") { userField.forceActiveFocus(); return }
        busy = true; status = ""; failed = false
        if (!Greetd.available) { status = "greetd is not running (preview mode)"; busy = false; return }
        Greetd.createSession(userField.text)
    }
    function fail(msg) {
        status = msg; busy = false; failed = true
        passField.text = ""; passField.forceActiveFocus()
        shake.restart(); flash.restart()
    }

    Connections {
        target: Greetd
        function onAuthMessage(message, error, responseRequired, echoResponse) {
            if (responseRequired) Greetd.respond(passField.text)
            else { if (error) root.status = message; Greetd.respond("") }
        }
        function onAuthFailure(message) { root.fail(message && message.length ? message : "Wrong password") }
        function onError(error) { root.fail(error); Greetd.cancelSession() }
        function onReadyToLaunch() { root.status = "Welcome back"; outro.start() }
    }

    // one shared clock for every slow animation (seconds)
    QtObject {
        id: clockT; property real t: 0
        property double t0: Date.now()
        property Timer tick: Timer { interval: 33; running: true; repeat: true; onTriggered: clockT.t = (Date.now() - clockT.t0) / 1000 }
    }
    // heartbeat: two quick swells then rest, every 2.2 s (like the splash)
    function beat(t) {
        var u = (t % 2.2) / 2.2 * 110
        function bump(v) { return (v < 0 || v > 1) ? 0 : Math.sin(v * Math.PI) }
        return Math.max(bump(u / 14), bump((u - 18) / 16) * 0.7)
    }

    FloatingWindow {
        id: win
        visible: true
        color: root.ink0
        implicitWidth: 1280; implicitHeight: 800

        // ------------------------------------------------------- background
        Image {
            id: smoke
            source: "file://" + root.assets + "/background.jpg"
            fillMode: Image.PreserveAspectCrop
            width: parent.width * 1.12; height: parent.height * 1.12
            x: -parent.width * 0.06 + Math.sin(clockT.t / 23) * parent.width * 0.03
            y: -parent.height * 0.06 + Math.cos(clockT.t / 31) * parent.height * 0.02
            visible: false
            asynchronous: true
        }
        MultiEffect {
            source: smoke; x: smoke.x; y: smoke.y; width: smoke.width; height: smoke.height
            blurEnabled: true; blur: 0.45; blurMax: 40
            brightness: -0.12
            opacity: intro.bg
        }
        Rectangle {   // vignette so the centre reads
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0.0; color: Qt.rgba(0.031, 0.027, 0.039, 0.55) }
                GradientStop { position: 0.45; color: Qt.rgba(0.031, 0.027, 0.039, 0.35) }
                GradientStop { position: 1.0; color: Qt.rgba(0.031, 0.027, 0.039, 0.92) }
            }
        }

        // embers rising
        Repeater {
            model: 30
            Rectangle {
                id: ember
                required property int index
                property real seed: (index * 7919 % 1000) / 1000
                width: 2 + seed * 4; height: width; radius: width / 2
                color: index % 4 === 0 ? root.gold : root.bright
                x: win.width * ((index * 0.137 + seed * 0.31) % 1) + Math.sin(clockT.t * (0.4 + seed) + index) * 18
                opacity: 0
                SequentialAnimation on y {
                    loops: Animation.Infinite
                    PauseAnimation { duration: ember.seed * 9000 }
                    NumberAnimation { from: win.height + 20; to: win.height * 0.15; duration: 16000 + ember.seed * 12000 }
                }
                SequentialAnimation on opacity {
                    loops: Animation.Infinite
                    PauseAnimation { duration: ember.seed * 9000 }
                    NumberAnimation { from: 0; to: 0.25 + ember.seed * 0.45; duration: 3000 }
                    NumberAnimation { to: 0; duration: 13000 + ember.seed * 12000 }
                }
            }
        }

        // ------------------------------------------------------- clock
        Column {
            id: clockCol
            anchors.top: parent.top; anchors.topMargin: win.height * 0.07
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 4; opacity: intro.top
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 64; font.weight: Font.Light
                text: Qt.formatTime(now.d, "h:mm")
                Text {
                    anchors.left: parent.right; anchors.leftMargin: 8; anchors.baseline: parent.baseline
                    color: root.blood; font.family: "JetBrainsMono NF"; font.pixelSize: 20; font.weight: Font.Bold
                    text: Qt.formatTime(now.d, "AP")
                }
            }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                color: root.dim; font.family: "JetBrainsMono NF"; font.pixelSize: 15; font.letterSpacing: 3
                text: Qt.formatDate(now.d, "dddd · MMMM d").toUpperCase()
            }
        }
        QtObject {
            id: now; property date d: new Date()
            property Timer tick: Timer { interval: 1000; running: true; repeat: true; onTriggered: now.d = new Date() }
        }

        // ------------------------------------------------------- the logo, bleeding live
        BloodLogo {
            id: logo
            assets: root.assets
            s: Math.min(0.72, win.width * 0.45 / 871, win.height * 0.40 / 540)
            anchors.horizontalCenter: parent.horizontalCenter
            y: Math.max(win.height * 0.20, clockCol.y + clockCol.height + win.height * 0.035) + (1 - intro.logo) * 14
            opacity: intro.logo
            t: clockT.t
            beat: root.beat(clockT.t)
            flare: outroFx.flare + (root.failed ? 0.3 : 0)
        }

        // ------------------------------------------------------- card
        Rectangle {
            id: card
            width: 380; height: cardCol.implicitHeight + 48
            radius: 22
            anchors.horizontalCenter: parent.horizontalCenter
            y: logo.y + logo.height + 6 + (1 - intro.form) * 18
            opacity: intro.form
            color: Qt.rgba(0.114, 0.094, 0.125, 0.72)
            border.color: root.failed ? root.blood : Qt.rgba(1, 1, 1, 0.07); border.width: 1
            Behavior on border.color { ColorAnimation { duration: 220 } }
            transform: Translate { id: shakeX }
            layer.enabled: true
            layer.effect: MultiEffect { shadowEnabled: true; shadowColor: "#000000"; shadowBlur: 0.9; shadowOpacity: 0.6; shadowVerticalOffset: 8 }

            Column {
                id: cardCol
                anchors { left: parent.left; right: parent.right; top: parent.top; margins: 24 }
                spacing: 16

                // avatar + name
                Row {
                    spacing: 14
                    anchors.horizontalCenter: parent.horizontalCenter
                    Rectangle {
                        width: 52; height: 52; radius: 26
                        gradient: Gradient {
                            GradientStop { position: 0; color: root.bright }
                            GradientStop { position: 1; color: root.deep }
                        }
                        Text {
                            anchors.centerIn: parent
                            text: (userField.text || "?").charAt(0).toUpperCase()
                            color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 24; font.weight: Font.Bold
                        }
                        Rectangle {   // ring that pulses with the heartbeat
                            anchors.centerIn: parent
                            width: parent.width + 8 + 6 * root.beat(clockT.t); height: width; radius: width / 2
                            color: "transparent"; border.color: root.blood; border.width: 1.5
                            opacity: 0.25 + 0.5 * root.beat(clockT.t)
                        }
                    }
                    Column {
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 2
                        TextInput {
                            id: userField
                            Keys.onPressed: (e) => { if (e.key === Qt.Key_F2) { root.serverMode = !root.serverMode; e.accepted = true } }
                            width: 220
                            color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 20; font.weight: Font.Bold
                            text: root.defaultUser; selectByMouse: true
                            KeyNavigation.tab: passField
                            onAccepted: passField.forceActiveFocus()
                            Text { visible: !parent.text.length; text: "username"; color: root.faint; font: parent.font }
                        }
                        Text {
                            text: root.serverMode ? "󰒋  " + root.sessionName + " · SERVER MODE  (F2: laptop)"
                                                  : "󰖲  " + root.sessionName + "  (F2: server mode)"
                            color: root.serverMode ? root.gold : root.dim
                            font.family: "JetBrainsMono NF"; font.pixelSize: 12; font.letterSpacing: 1
                            MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.serverMode = !root.serverMode }
                        }
                    }
                }

                // password
                Rectangle {
                    width: parent.width; height: 48; radius: 14
                    color: Qt.rgba(0.031, 0.027, 0.039, 0.65)
                    border.color: root.failed ? root.blood : passField.activeFocus ? root.blood : root.overlay
                    border.width: passField.activeFocus ? 2 : 1
                    Behavior on border.color { ColorAnimation { duration: 180 } }
                    Text { text: "󰌾"; color: passField.activeFocus ? root.bright : root.dim; font.family: "JetBrainsMono NF"; font.pixelSize: 17; anchors.verticalCenter: parent.verticalCenter; x: 16 }
                    TextInput {
                        id: passField
                        Keys.onPressed: (e) => { if (e.key === Qt.Key_F2) { root.serverMode = !root.serverMode; e.accepted = true } }
                        anchors.fill: parent; anchors.leftMargin: 46; anchors.rightMargin: 54
                        verticalAlignment: TextInput.AlignVCenter
                        color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 16; font.letterSpacing: 2
                        echoMode: TextInput.Password; passwordCharacter: "•"
                        focus: true
                        KeyNavigation.backtab: userField
                        onAccepted: root.login()
                        onTextChanged: if (text.length) root.failed = false
                        Keys.onEscapePressed: { text = ""; root.status = ""; root.failed = false }
                        Text {
                            visible: !parent.text.length; anchors.verticalCenter: parent.verticalCenter
                            text: "Password"; color: root.faint; font.family: "JetBrainsMono NF"; font.pixelSize: 15; font.letterSpacing: 0
                        }
                    }
                    Rectangle {   // go / spinner
                        width: 38; height: 38; radius: 11
                        anchors.right: parent.right; anchors.rightMargin: 5; anchors.verticalCenter: parent.verticalCenter
                        color: goArea.containsMouse ? root.bright : root.blood
                        Behavior on color { ColorAnimation { duration: 140 } }
                        Text {
                            anchors.centerIn: parent; color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 16
                            text: root.busy ? "󰑓" : "󰁔"
                            RotationAnimation on rotation { running: root.busy; from: 0; to: 360; duration: 900; loops: Animation.Infinite }
                        }
                        MouseArea { id: goArea; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.login() }
                    }
                }

                Text {
                    width: parent.width; height: 16
                    horizontalAlignment: Text.AlignHCenter
                    text: root.status
                    color: root.busy || root.status === "Welcome back" ? root.dim : root.bright
                    font.family: "JetBrainsMono NF"; font.pixelSize: 13
                    elide: Text.ElideRight
                }
            }
            SequentialAnimation {
                id: shake
                NumberAnimation { target: shakeX; property: "x"; to: -14; duration: 50 }
                NumberAnimation { target: shakeX; property: "x"; to: 12; duration: 70 }
                NumberAnimation { target: shakeX; property: "x"; to: -7; duration: 70 }
                NumberAnimation { target: shakeX; property: "x"; to: 0; duration: 60 }
            }
        }

        // red flash on a wrong password
        Rectangle {
            id: flashRect; anchors.fill: parent; color: root.blood; opacity: 0
            SequentialAnimation {
                id: flash
                NumberAnimation { target: flashRect; property: "opacity"; to: 0.16; duration: 70 }
                NumberAnimation { target: flashRect; property: "opacity"; to: 0; duration: 420; easing.type: Easing.OutCubic }
            }
        }

        // ------------------------------------------------------- footer
        Text {
            anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: 30
            readonly property string host: Quickshell.env("MONARCH_GREETER_HOST") || ""
            text: "󰌢  " + host; color: root.dim; opacity: intro.top * 0.8
            font.family: "JetBrainsMono NF"; font.pixelSize: 13; font.letterSpacing: 1
            visible: host !== ""
        }
        Row {
            anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.margins: 26
            spacing: 10; opacity: intro.top
            Repeater {
                model: [ { icon: "󰤄", cmd: ["systemctl", "suspend"], tip: "Sleep" },
                         { icon: "󰜉", cmd: ["systemctl", "reboot"], tip: "Restart" },
                         { icon: "󰐥", cmd: ["systemctl", "poweroff"], tip: "Shut down" } ]
                Rectangle {
                    id: pbtn
                    required property var modelData
                    width: pa.containsMouse ? 44 + tipText.implicitWidth + 10 : 44; height: 44; radius: 14
                    color: pa.containsMouse ? Qt.rgba(0.114, 0.094, 0.125, 0.85) : "transparent"
                    border.color: pa.containsMouse ? root.overlay : "transparent"; border.width: 1
                    Behavior on width { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
                    clip: true
                    Text { id: ico; x: 13; anchors.verticalCenter: parent.verticalCenter; text: pbtn.modelData.icon; color: pa.containsMouse ? root.bright : root.dim; font.family: "JetBrainsMono NF"; font.pixelSize: 18 }
                    Text { id: tipText; x: 40; anchors.verticalCenter: parent.verticalCenter; text: pbtn.modelData.tip; color: root.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 13; opacity: pa.containsMouse ? 1 : 0 }
                    MouseArea { id: pa; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: power.exec(pbtn.modelData.cmd) }
                }
            }
        }
        Process { id: power; function exec(c) { command = c; running = true } }

        // ------------------------------------------------------- intro / outro
        QtObject { id: intro; property real bg: 0; property real logo: 0; property real form: 0; property real top: 0 }
        SequentialAnimation {
            running: true
            ParallelAnimation {
                NumberAnimation { target: intro; property: "logo"; to: 1; duration: 600; easing.type: Easing.OutCubic }
                NumberAnimation { target: intro; property: "bg"; to: 1; duration: 1200; easing.type: Easing.OutCubic }
            }
            ParallelAnimation {
                NumberAnimation { target: intro; property: "form"; to: 1; duration: 650; easing.type: Easing.OutCubic }
                NumberAnimation { target: intro; property: "top"; to: 1; duration: 900 }
            }
        }
        QtObject { id: outroFx; property real flare: 0 }
        Rectangle { id: curtain; anchors.fill: parent; color: root.ink0; opacity: 0 }
        SequentialAnimation {
            id: outro
            NumberAnimation { target: outroFx; property: "flare"; to: 1; duration: 260; easing.type: Easing.OutCubic }
            NumberAnimation { target: curtain; property: "opacity"; to: 1; duration: 520; easing.type: Easing.InCubic }
            ScriptAction { script: Greetd.launch(["env", "MONARCH_PROFILE=" + (root.serverMode ? "server" : "laptop")].concat(root.sessionCmd.split(" "))) }
        }
    }
}
