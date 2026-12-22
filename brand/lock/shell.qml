// MonARCH lock screen (Quickshell). Started by bin/monarch-lock, which falls
// back to hyprlock if this ever fails to lock or crashes.
//
// The bleeding logo from the boot splash and login screen, over your desktop
// blurred and stained red, with the heartbeat glow, embers, a big clock,
// battery and Caps Lock warnings. Wrong password: the field shakes and the
// screen flashes red. Right password: the logo flares and everything fades.
//
// MONARCH_LOCK_PREVIEW=1 shows it in an ordinary window instead of locking,
// and accepts only the test password "letmein" (no PAM), for trying it out.
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import Quickshell.Services.Pam

ShellRoot {
    id: root
    // A reload would destroy the lock object and drop the lock: never reload.
    settings.watchFiles: false

    readonly property bool preview: Quickshell.env("MONARCH_LOCK_PREVIEW") === "1"
    readonly property string assets: Quickshell.env("MONARCH_LOCK_ASSETS") || (Quickshell.env("HOME") + "/.local/share/monarch/lock")
    readonly property string shotDir: Quickshell.env("XDG_RUNTIME_DIR") || "/tmp"
    readonly property string shots: Quickshell.env("MONARCH_LOCK_SHOTS") || ""   // space-separated output names
    readonly property string user: Quickshell.env("USER") || "you"
    function hasShot(name) { return name !== "" && (" " + shots + " ").indexOf(" " + name + " ") >= 0 }

    property string pw: ""
    property bool busy: false
    property bool failed: false
    property string status: ""
    property bool capsLock: false
    property date now: new Date()
    property real tick: 0

    // one clock for every animation (seconds), 30 times a second
    property double t0: Date.now()
    Timer { interval: 33; running: true; repeat: true; onTriggered: root.tick = (Date.now() - root.t0) / 1000 }
    Timer { interval: 1000; running: true; repeat: true; onTriggered: root.now = new Date() }

    // Caps Lock: the keyboard LED in sysfs
    FileView { id: caps; path: Quickshell.env("MONARCH_CAPS_LED") || "/sys/class/leds/input4::capslock/brightness" }
    Timer { interval: 400; running: true; repeat: true; onTriggered: { caps.reload(); root.capsLock = caps.text().trim() !== "" && caps.text().trim() !== "0" } }

    property QtObject intro: QtObject { property real bg: 0; property real front: 0; property real flare: 0 }
    SequentialAnimation {
        running: true
        NumberAnimation { target: root.intro; property: "bg"; to: 1; duration: 450; easing.type: Easing.OutCubic }
        NumberAnimation { target: root.intro; property: "front"; to: 1; duration: 500; easing.type: Easing.OutCubic }
    }
    SequentialAnimation {
        id: outro
        NumberAnimation { target: root.intro; property: "flare"; to: 1; duration: 220; easing.type: Easing.OutCubic }
        ParallelAnimation {
            NumberAnimation { target: root.intro; property: "front"; to: 0; duration: 380; easing.type: Easing.InCubic }
            NumberAnimation { target: root.intro; property: "bg"; to: 0; duration: 420; easing.type: Easing.InCubic }
        }
        ScriptAction { script: { if (!root.preview) sessionLock.locked = false; Qt.quit() } }
    }

    function submit() {
        if (busy || pw === "") return
        busy = true; failed = false; status = ""
        if (preview) { previewCheck.start(); return }
        pam.start()
    }
    function done(ok, msg) {
        busy = false
        if (ok) { status = ""; outro.start(); return }
        pw = ""; status = msg; failed = false; failed = true
    }
    Timer { id: previewCheck; interval: 600; onTriggered: root.done(root.pw === "letmein", "Wrong password") }

    PamContext {
        id: pam
        config: "hyprlock"          // /etc/pam.d/hyprlock, same rules as hyprlock
        configDirectory: Quickshell.env("MONARCH_LOCK_PAM_DIR") || "/etc/pam.d"   // tests only
        onPamMessage: { if (responseRequired) respond(root.pw) }
        onCompleted: result => {
            if (result === PamResult.Success) root.done(true, "")
            else if (result === PamResult.MaxTries) root.done(false, "Too many tries. Wait a moment.")
            else root.done(false, "Wrong password")
        }
        onError: error => root.done(false, "Could not check the password")
    }

    // Tests only (MONARCH_LOCK_PAM_DIR set): type a password over IPC. It still
    // has to pass the PAM check, so this is no way around the lock.
    IpcHandler {
        target: "monarchlock"
        enabled: !!Quickshell.env("MONARCH_LOCK_PAM_DIR")
        function type(text: string): void { root.pw = text; root.submit() }
    }

    // Server mode: a paired remote session (MonARCH Link, Moonlight) is
    // starting. `monarch server remote begin` writes a one-time token to
    // $XDG_RUNTIME_DIR (only you can read it) and passes it here; the laptop's
    // own screen and keyboard are already off by then.
    FileView { id: remoteToken; path: (Quickshell.env("XDG_RUNTIME_DIR") || "/tmp") + "/monarch-remote-token"; blockLoading: true }
    IpcHandler {
        target: "monarchremote"
        function unlock(token: string): void {
            remoteToken.reload()
            var want = remoteToken.text().trim()
            if (root.preview || want.length < 32 || token !== want) return
            root.done(true, "")
        }
    }

    // ---------------------------------------------------------------- real lock
    WlSessionLock {
        id: sessionLock
        locked: !root.preview
        WlSessionLockSurface {
            id: surface
            color: "#08070a"
            LockUi { anchors.fill: parent; lock: root; screenName: surface.screen ? surface.screen.name : "" }
        }
    }

    // ---------------------------------------------------------------- preview
    LazyLoader {
        active: root.preview
        FloatingWindow {
            visible: true; color: "#08070a"
            implicitWidth: 1280; implicitHeight: 800
            title: "MonARCH lock (preview)"
            LockUi { anchors.fill: parent; lock: root; screenName: Quickshell.env("MONARCH_LOCK_PREVIEW_SCREEN") || "" }
        }
    }
}
