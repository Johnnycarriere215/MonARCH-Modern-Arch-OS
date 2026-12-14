/* MonARCH installer slideshow: plain text on obsidian, no pictures to go stale. */
import QtQuick 2.15;
import calamares.slideshow 1.0;

Presentation {
    id: presentation
    Timer {
        interval: 20000
        running: presentation.activatedInCalamares
        repeat: true
        onTriggered: presentation.goToNextSlide()
    }

    component Card: Slide {
        property string heading
        property string body
        anchors.fill: parent
        Rectangle { anchors.fill: parent; color: "#0e0c10" }
        Column {
            anchors.centerIn: parent
            width: parent.width * 0.75
            spacing: 18
            Text { text: heading; color: "#c8323f"; font.pixelSize: 34; font.bold: true
                   width: parent.width; wrapMode: Text.WordWrap; horizontalAlignment: Text.AlignHCenter }
            Text { text: body; color: "#e8e0d4"; font.pixelSize: 18; lineHeight: 1.3
                   width: parent.width; wrapMode: Text.WordWrap; horizontalAlignment: Text.AlignHCenter }
        }
    }

    Card { heading: "MonARCH is installing"
           body: "A Hyprland rice that looks great and doesn't fight you.\n\nThis takes 10 to 30 minutes, most of it downloading. Keep the computer plugged in and online." }
    Card { heading: "Super + Space"
           body: "Opens the app launcher. Super + Alt + Space opens the MonARCH menu: themes, wallpapers, the bar, window style, updates." }
    Card { heading: "Undo button built in"
           body: "Every update takes a snapshot first. If one goes wrong, pick an older snapshot from the boot menu and you're back." }
    Card { heading: "Themes in one click"
           body: "Each theme changes the colours, wallpaper, bar and lock screen together. Super + Ctrl + Shift + Space opens the picker." }
    Card { heading: "Almost there"
           body: "When it finishes, take out the USB stick and restart. You'll land on the MonARCH login screen." }
}
