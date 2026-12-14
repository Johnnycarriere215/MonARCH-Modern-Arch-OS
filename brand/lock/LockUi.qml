// What one screen of the MonARCH lock shows. Used by shell.qml, once per
// monitor (real lock) or in a window (preview). State lives on `lock`, the
// shell's root, so every monitor shows the same password dots and messages.
import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Services.UPower

Item {
    id: ui
    required property var lock        // the ShellRoot: pw, busy, failed, status, tick, submit()
    property string screenName: ""

    // MonARCH theme
    readonly property color ink0:    "#08070a"
    readonly property color fg:      "#e8e0d4"
    readonly property color dim:     "#8a7f86"
    readonly property color faint:   "#5a4f5e"
    readonly property color overlay: "#2a2230"
    readonly property color blood:   "#c8323f"
    readonly property color bright:  "#e5484d"
    readonly property color deep:    "#7a1420"
    readonly property color gold:    "#d9a54a"

    function beat(t) {
        var u = (t % 2.2) / 2.2 * 110
        function bump(v) { return (v < 0 || v > 1) ? 0 : Math.sin(v * Math.PI) }
        return Math.max(bump(u / 14), bump((u - 18) / 16) * 0.7)
    }
    readonly property real t: lock.tick

    // ------------------------------------------------------------ background
    // The desktop as it was when you locked, blurred and stained red; the
    // crimson smoke if there is no screenshot.
    Rectangle { anchors.fill: parent; color: ui.ink0 }
    Image {
        id: shot
        anchors.fill: parent
        fillMode: Image.PreserveAspectCrop
        source: {
            var s = lock.shotDir + "/monarch-lock-" + ui.screenName + ".png"
            return lock.hasShot(ui.screenName) ? "file://" + s : "file://" + lock.assets + "/background.jpg"
        }
        visible: false
        cache: false
    }
    MultiEffect {
        source: shot; anchors.fill: parent
        blurEnabled: true; blur: 1.0; blurMax: 64
        brightness: -0.42; saturation: -0.8
        colorization: 0.65; colorizationColor: ui.deep
        opacity: lock.intro.bg
        scale: 1.06 - 0.06 * lock.intro.bg
    }
    Rectangle {   // vignette
        anchors.fill: parent
        gradient: Gradient {
            GradientStop { position: 0.0; color: Qt.rgba(0.031, 0.027, 0.039, 0.55) }
            GradientStop { position: 0.5; color: Qt.rgba(0.031, 0.027, 0.039, 0.25) }
            GradientStop { position: 1.0; color: Qt.rgba(0.031, 0.027, 0.039, 0.9) }
        }
    }
    Rectangle {   // red pulse from the bottom edge with the heartbeat
        anchors.left: parent.left; anchors.right: parent.right; anchors.bottom: parent.bottom
        height: parent.height * 0.35
        opacity: 0.10 + 0.12 * ui.beat(ui.t)
        gradient: Gradient {
            GradientStop { position: 0.0; color: "transparent" }
            GradientStop { position: 1.0; color: ui.blood }
        }
    }

    // embers
    Repeater {
        model: 24
        Rectangle {
            id: ember
            required property int index
            property real seed: (index * 7919 % 1000) / 1000
            width: 2 + seed * 3; height: width; radius: width / 2
            color: index % 4 === 0 ? ui.gold : ui.bright
            x: ui.width * ((index * 0.137 + seed * 0.31) % 1) + Math.sin(ui.t * (0.4 + seed) + index) * 16
            opacity: 0
            SequentialAnimation on y {
                loops: Animation.Infinite
                PauseAnimation { duration: ember.seed * 8000 }
                NumberAnimation { from: ui.height + 20; to: ui.height * 0.2; duration: 15000 + ember.seed * 12000 }
            }
            SequentialAnimation on opacity {
                loops: Animation.Infinite
                PauseAnimation { duration: ember.seed * 8000 }
                NumberAnimation { from: 0; to: 0.2 + ember.seed * 0.4; duration: 3000 }
                NumberAnimation { to: 0; duration: 12000 + ember.seed * 12000 }
            }
        }
    }

    // everything in front slides up in on lock and drops away on unlock
    Item {
        id: front
        anchors.fill: parent
        opacity: lock.intro.front
        transform: Translate { y: (1 - lock.intro.front) * 24 }

        // -------------------------------------------------------- clock
        Column {
            id: clockCol
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height * 0.09
            spacing: 6
            Row {
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: 10
                Text {
                    id: hm
                    color: ui.fg; font.family: "JetBrainsMono NF"; font.pixelSize: Math.round(Math.min(110, ui.height * 0.13)); font.weight: Font.Light
                    text: Qt.formatTime(lock.now, "h:mm")
                }
                Text {
                    anchors.baseline: hm.baseline
                    color: ui.blood; font.family: "JetBrainsMono NF"; font.pixelSize: Math.round(Math.min(28, ui.height * 0.034)); font.weight: Font.Bold
                    text: Qt.formatTime(lock.now, "AP")
                }
            }
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                color: ui.dim; font.family: "JetBrainsMono NF"; font.pixelSize: 17; font.letterSpacing: 4
                text: Qt.formatDate(lock.now, "dddd · MMMM d").toUpperCase()
            }
        }

        // -------------------------------------------------------- logo, bleeding
        BloodLogo {
            id: logo
            assets: lock.assets
            s: Math.min(0.62, ui.width * 0.40 / 871, ui.height * 0.42 / 540)
            anchors.horizontalCenter: parent.horizontalCenter
            y: Math.max(parent.height * 0.34, clockCol.y + clockCol.height + parent.height * 0.05)
            t: ui.t
            beat: ui.beat(ui.t)
            flare: lock.intro.flare + (lock.failed ? 0.35 : 0)
        }

        // -------------------------------------------------------- password
        Item {
            id: entry
            width: 360; height: 52
            anchors.horizontalCenter: parent.horizontalCenter
            y: logo.y + logo.height + 10
            transform: Translate { id: shakeX }

            Rectangle {
                anchors.fill: parent; radius: 26
                color: Qt.rgba(0.114, 0.094, 0.125, 0.72)
                border.color: lock.failed ? ui.bright : field.activeFocus ? ui.blood : ui.overlay
                border.width: lock.failed || field.activeFocus ? 2 : 1
                Behavior on border.color { ColorAnimation { duration: 180 } }
                layer.enabled: true
                layer.effect: MultiEffect { shadowEnabled: true; shadowColor: "#000000"; shadowBlur: 0.8; shadowOpacity: 0.55; shadowVerticalOffset: 6 }
            }
            Rectangle {   // avatar initial
                x: 6; anchors.verticalCenter: parent.verticalCenter
                width: 40; height: 40; radius: 20
                gradient: Gradient {
                    GradientStop { position: 0; color: ui.bright }
                    GradientStop { position: 1; color: ui.deep }
                }
                Text {
                    anchors.centerIn: parent; color: ui.fg
                    font.family: "JetBrainsMono NF"; font.pixelSize: 18; font.weight: Font.Bold
                    text: lock.user.charAt(0).toUpperCase()
                }
                Rectangle {
                    anchors.centerIn: parent
                    width: parent.width + 6 + 5 * ui.beat(ui.t); height: width; radius: width / 2
                    color: "transparent"; border.color: ui.blood; border.width: 1.5
                    opacity: 0.2 + 0.5 * ui.beat(ui.t)
                }
            }
            TextInput {
                id: field
                anchors.fill: parent; anchors.leftMargin: 60; anchors.rightMargin: 52
                verticalAlignment: TextInput.AlignVCenter
                color: ui.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 17; font.letterSpacing: 3
                echoMode: TextInput.Password; passwordCharacter: "•"
                focus: true
                enabled: !lock.busy
                onTextChanged: { if (text !== lock.pw) lock.pw = text }
                onAccepted: lock.submit()
                Keys.onEscapePressed: { lock.pw = ""; lock.failed = false; lock.status = "" }
                Connections { target: lock; function onPwChanged() { if (field.text !== lock.pw) field.text = lock.pw } }
                Text {
                    visible: !parent.text.length; anchors.verticalCenter: parent.verticalCenter
                    text: "Locked · " + lock.user; color: ui.faint
                    font.family: "JetBrainsMono NF"; font.pixelSize: 15; font.letterSpacing: 0
                }
            }
            Rectangle {   // go / spinner
                width: 40; height: 40; radius: 20
                anchors.right: parent.right; anchors.rightMargin: 6; anchors.verticalCenter: parent.verticalCenter
                color: go.containsMouse ? ui.bright : ui.blood
                Text {
                    anchors.centerIn: parent; color: ui.fg; font.family: "JetBrainsMono NF"; font.pixelSize: 17
                    text: lock.busy ? "󰑓" : "󰌾"
                    RotationAnimation on rotation { running: lock.busy; from: 0; to: 360; duration: 900; loops: Animation.Infinite }
                    onTextChanged: if (!lock.busy) rotation = 0
                }
                MouseArea { id: go; anchors.fill: parent; hoverEnabled: true; onClicked: lock.submit() }
            }
            Connections {
                target: lock
                function onFailedChanged() { if (lock.failed) shake.restart() }
            }
            SequentialAnimation {
                id: shake
                NumberAnimation { target: shakeX; property: "x"; to: -14; duration: 50 }
                NumberAnimation { target: shakeX; property: "x"; to: 12; duration: 70 }
                NumberAnimation { target: shakeX; property: "x"; to: -7; duration: 70 }
                NumberAnimation { target: shakeX; property: "x"; to: 0; duration: 60 }
            }
        }
        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            y: entry.y + entry.height + 14
            text: lock.status
            color: lock.failed ? ui.bright : ui.dim
            font.family: "JetBrainsMono NF"; font.pixelSize: 13
        }

        // -------------------------------------------------------- footer
        Row {
            anchors.left: parent.left; anchors.bottom: parent.bottom; anchors.margins: 30
            spacing: 18
            Text {
                visible: UPower.displayDevice && UPower.displayDevice.isLaptopBattery
                readonly property var d: UPower.displayDevice
                readonly property int pct: d ? Math.round(d.percentage * 100) : 0
                readonly property bool charging: d ? (d.state === UPowerDeviceState.Charging || d.state === UPowerDeviceState.FullyCharged) : false
                text: (charging ? "󰂄 " : pct > 60 ? "󰁹 " : pct > 25 ? "󰁿 " : "󰁺 ") + pct + "%"
                color: pct <= 15 && !charging ? ui.bright : ui.dim
                font.family: "JetBrainsMono NF"; font.pixelSize: 14
            }
            Text {
                visible: lock.capsLock
                text: "󰪛  Caps Lock is on"; color: ui.gold
                font.family: "JetBrainsMono NF"; font.pixelSize: 14
            }
        }
        Text {
            anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.margins: 30
            text: "MONARCH"; color: ui.faint
            font.family: "JetBrainsMono NF"; font.pixelSize: 13; font.letterSpacing: 6
        }
    }

    // red flash on a wrong password
    Rectangle {
        id: flashRect; anchors.fill: parent; color: ui.blood; opacity: 0
        Connections { target: lock; function onFailedChanged() { if (lock.failed) flash.restart() } }
        SequentialAnimation {
            id: flash
            NumberAnimation { target: flashRect; property: "opacity"; to: 0.18; duration: 70 }
            NumberAnimation { target: flashRect; property: "opacity"; to: 0; duration: 450; easing.type: Easing.OutCubic }
        }
    }
}
