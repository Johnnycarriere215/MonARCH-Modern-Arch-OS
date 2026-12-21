# MonARCH's own apps

Each folder is a PKGBUILD that turns one of the MonARCH apps' GitHub release
downloads into a real pacman package, so pacman owns, updates and removes it.

| Package | App | Installed |
|---|---|---|
| monarch-code | MonARCH Code (editor) | preinstalled |
| monarch-suite | MonARCH Suite | preinstalled |
| monarch-notes | Notes (Omawrite fork): text editor and notes | preinstalled |
| omacalc | Calculator (Omacalc, built from source) | preinstalled |
| soundcraft | SoundCraft (DAW) | `monarch install soundcraft`, Menu → Install → DAW |
| monarch-film | MonARCH Film (video editor) | `monarch install film`, Menu → Install → Video Editor |

Build and install one by hand: `monarch app build <name>`.
New release upstream: bump `pkgver` (and the asset name), refresh `sha256sums`.
