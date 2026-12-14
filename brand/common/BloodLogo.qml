// The bloody MONARCH logo, bleeding live. Shared by the login screen, the
// lock screen and the "bleed" screensaver; the Plymouth splash runs the same
// model (brand/plymouth/monarch.script). Data: bleed.json from bloody.py.
//
// Each stream: hidden until `start`, then every `cycle` seconds it
//   runs down to `len` (head first), swells a bead on its tip every `drip`
//   seconds which falls to `floor` and splats, and for the last `dry` seconds
//   fades out (dries) before running again.
//
// Size: width = w * s, height = (body_h + floor + 2 * bead_r) * s.
import QtQuick
import Quickshell.Io

Item {
    id: blood
    property string assets: ""
    property real s: 0.6            // scale of the 1:1 artwork
    property real t: 0              // seconds; drive it from a running clock
    property real beat: 0           // 0..1 heartbeat for the glow
    property real flare: 0          // 0..1 extra glow (unlock / login)
    property real glowBase: 0.18
    property bool showFloor: true   // splats on an invisible floor under the logo

    readonly property color red: "#c8323f"
    readonly property color deep: "#7a1420"
    readonly property color bright: "#e5484d"

    property var d: ({ w: 871, body_h: 130, drip_h: 130, floor: 264, stream_w: 8.6, bead_r: 6.8, gravity: 1500, dry: 1.2, streams: [] })
    FileView {
        path: blood.assets + "/bleed.json"
        blockLoading: true
        onLoaded: { try { blood.d = JSON.parse(text()) } catch (e) { console.warn("bleed.json: " + e) } }
    }

    width: d.w * s
    height: (d.body_h + d.floor + 2 * d.bead_r) * s

    Image {   // heartbeat glow
        id: glow
        source: blood.assets ? "file://" + blood.assets + "/glow.png" : ""
        anchors.horizontalCenter: parent.horizontalCenter
        y: -((sourceSize.height - blood.d.body_h) / 2) * blood.s
        width: sourceSize.width * blood.s; height: sourceSize.height * blood.s
        opacity: Math.min(1, blood.glowBase + 0.42 * blood.beat + blood.flare * 0.8)
        smooth: true
    }
    Image {
        source: blood.assets ? "file://" + blood.assets + "/body.png" : ""
        width: blood.d.w * blood.s; height: blood.d.body_h * blood.s
        smooth: false
    }

    Item {   // everything below the letters
        y: blood.d.body_h * blood.s
        width: parent.width; height: (blood.d.floor + 2 * blood.d.bead_r) * blood.s

        Image {   // the drips that are part of the lettering
            source: blood.assets ? "file://" + blood.assets + "/drip.png" : ""
            width: sourceSize.width * blood.s; height: sourceSize.height * blood.s
            smooth: false
        }

        Repeater {
            model: blood.d.streams
            Item {
                id: st
                required property var modelData
                required property int index
                readonly property var c: modelData
                readonly property real sz: blood.s
                readonly property real r0: blood.d.bead_r
                readonly property real dry: blood.d.dry
                readonly property real ts: blood.t - c.start
                readonly property bool on: ts >= 0
                readonly property real sc: on ? ts % c.cycle : 0
                readonly property real len: !on ? 0
                    : sc < c.run ? c.len * (1 - Math.pow(1 - sc / c.run, 2.4))
                    : c.len + Math.sin(blood.t * 1.7 + index) * 1.5
                readonly property real fade: !on ? 0 : sc > c.cycle - dry ? Math.max(0, 1 - (sc - (c.cycle - dry)) / dry) : 1
                readonly property real tip: c.top + len
                // drops
                readonly property real since: sc - c.run
                readonly property int k: since >= 0 ? Math.floor(since / c.drip) : -1
                readonly property real q: since >= 0 ? (since % c.drip) / c.drip : 0
                readonly property real beadR: sc < c.run ? r0 * 0.85 : q < 0.85 ? r0 * (0.7 + 0.6 * q / 0.85) : r0 * 0.55
                readonly property real td: k < 0 ? -1
                    : q >= 0.85 ? c.run + k * c.drip + 0.85 * c.drip
                    : k >= 1 ? c.run + (k - 1) * c.drip + 0.85 * c.drip : -1
                readonly property bool dropOk: on && td >= 0 && td < c.cycle - dry
                readonly property real fallFrom: c.top + c.len
                readonly property real tf: Math.sqrt(2 * Math.max(10, blood.d.floor - fallFrom) / blood.d.gravity)
                readonly property real tau: sc - td
                readonly property bool falling: dropOk && tau >= 0 && tau < tf
                readonly property bool splat: dropOk && blood.showFloor && tau >= tf && tau < tf + 0.45
                readonly property real sp: splat ? (tau - tf) / 0.45 : 0
                // drops that have hit the floor this cycle -> the pool under the stream
                readonly property int landed: !on || !blood.showFloor ? 0
                    : Math.max(0, Math.min(Math.floor((Math.min(sc, c.cycle - dry) - tf - c.run - 0.85 * c.drip) / c.drip) + 1,
                                           Math.ceil((c.cycle - dry - c.run - 0.85 * c.drip) / c.drip)))

                // the stream itself (stream.png: tapered and wet, stretched to length)
                Image {
                    source: blood.assets ? "file://" + blood.assets + "/stream.png" : ""
                    x: (st.c.x - blood.d.stream_w / 2) * st.sz; y: st.c.top * st.sz
                    width: blood.d.stream_w * st.sz; height: Math.max(0, st.len * st.sz)
                    visible: height > 0.5
                    opacity: st.fade
                    smooth: false
                }
                // bead on the tip: a block that swells, then lets go
                Rectangle {
                    visible: st.on && st.fade > 0
                    width: Math.round(st.beadR * 2 * st.sz); height: width
                    x: st.c.x * st.sz - width / 2; y: st.tip * st.sz - height * 0.3
                    color: "#9a1e2c"; opacity: st.fade
                    Rectangle { width: parent.width * 0.22; height: parent.height; color: blood.bright; opacity: 0.3 }
                }
                // falling drop: stretches as it speeds up and fades into the dark
                Rectangle {
                    readonly property real g: st.tau / st.tf
                    visible: st.falling
                    width: Math.round(st.r0 * 2 * st.sz); height: st.r0 * (2.4 + 1.4 * g) * st.sz
                    x: st.c.x * st.sz - width / 2
                    y: (st.fallFrom + (blood.d.floor - st.fallFrom) * g * g) * st.sz - height * 0.5
                    color: blood.red; opacity: 1 - g * g
                    Rectangle { width: parent.width * 0.22; height: parent.height; color: blood.bright; opacity: 0.4 }
                }
            }
        }
    }
}
