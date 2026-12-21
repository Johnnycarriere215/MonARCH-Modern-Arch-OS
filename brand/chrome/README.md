# Chrome new tab wallpaper

`monarch-newtab.jpg` (2560×1440): light ivory top-left, obsidian bottom-right,
a calm mid-tone through the middle where Chrome puts its logo, search bar and
shortcuts, so they read the same whichever MonARCH theme is on. The MonARCH
wordmark sits on the light side, the gold crown on the dark side.

Set it: open a new tab › **Customize Chrome** (pencil, bottom right) ›
**Change theme** › **Upload an image** › pick this file.

Rebuild: `rsvg-convert monarch-newtab-base.svg -o base.png`, then the wordmark
(`brand/bar-logo.png`, tinted `#2e2933`, 560 px wide, at +190+170) and a light
film grain are added with ImageMagick.
