<div align="center">

<img src="docs/branding/forma-logo.png" alt="Forma logo" width="128">

# Forma

**Your desktop, in focus.**

Material widgets, a wallpaper-inspired dashboard and an adaptive pill for GNOME.

![GNOME Shell 51](https://img.shields.io/badge/GNOME%20Shell-51-8b9cdb?style=flat-square) ![GPL 3.0 or later](https://img.shields.io/badge/license-GPL--3.0--or--later-b5a7dd?style=flat-square)

[Watch](#see-forma-in-action) · [Explore](#features) · [Install](#install) · [Dhruva Dock](#dhruva-dock) · [Privacy](#privacy)

</div>

## See Forma in action

**Panel and its four views**

https://github.com/user-attachments/assets/0365e725-8193-43ec-8885-8f6e38feeda6

**Desktop widgets and pill search**

https://github.com/user-attachments/assets/c7c0c165-d1bf-464d-a688-b67d99f2d4fa

## Features

**Make space for what matters.** Place widgets on the desktop or bring them together in a top-center panel. Colors and blur adapt to your wallpaper. In Forma Studio, adjust Pill transparency depth to make the pill more transparent or more opaque.

| View | What’s inside |
| --- | --- |
| **Dashboard** | Weather, clocks, calendar, media and your selected widgets |
| **Plan** | Focus sessions and local reminders |
| **Spaces** | Workspace overview and window switching |
| **Performance** | Available CPU, memory, GPU, network, storage and temperature readings |

The compact pill brings time, weather, media, reminders, workspace controls and search within reach. The clock remains visible alongside album artwork and Spotify lyrics. Search for apps, places and available files, or try `focus` and `remind 20m Stretch`.

Use the bell in the panel header to view and dismiss notifications. Arrange widgets on a grid, drag their edges to resize them, and reset each widget in Forma Studio. Right-click a widget for its options.

With Dash to Dock, Forma expands across the top when a window reaches the pill or is maximized. The time and weather popup includes a calendar and dismissible notifications.

## Install

Forma targets **GNOME Shell 51**. Install from source with GNOME extension tools, GLib schema tools, Python 3 with PyGObject, GTK 4, libadwaita and libsoup 3 available.

```bash
git clone https://github.com/Monish0711z/Forma-Widgets-GNOME.git
cd Forma-Widgets-GNOME
bash install.sh
```

Log out and back in after installation or updates. Open **Forma Studio** from the app launcher or the Forma tray menu.

On a fresh install, Forma starts with the merged panel, wallpaper-adaptive styling and the digital clock, calendar and weather widgets. Click the pill to open the dashboard. Use **Arrange widgets** or **Resize widgets** to customize the desktop layout, and enable more widgets in Forma Studio.

Forma can notify you when a new GitHub release is available; turn these notifications off in **Forma Studio → About**. Studio also checks GitHub Releases when opened. Choose **Update** to install a compatible release, then log out and back in. The updater requires `unzip` and `cp` and is for installations made with the GitHub source installer; extension-manager installations should use their own update mechanism. The first update will be available after a GitHub release is published.

Extension Manager availability depends on GNOME Extensions review.

## Dhruva Dock

[Dhruva Dock](https://github.com/NarkAgni/dhruva), by NarkAgni and contributors, can hold the workspace indicator, app launchers and system controls while Forma keeps its pill above the desktop. Enable Dhruva's panel mode and Forma's **Merge widgets into panel** option.

**Forma with Dhruva Dock**

https://github.com/user-attachments/assets/033ec8e8-16ff-407c-9bd8-11077d71b8bf

## Privacy

Weather searches send the entered city to [Open-Meteo](https://open-meteo.com/) and forecast requests use the selected coordinates. Forma does not use IP or device geolocation. Reminders, notes and focus settings remain in local GNOME settings.

Media controls use local MPRIS players. Player artwork may be fetched from its HTTPS address. Spotify lyrics use track information to query [LRCLIB](https://lrclib.net/). File searches use GNOME Files' local search provider when enabled.

## Development

Run `bash qa/check.sh` for syntax, model, schema and bundle checks. Run `bash build.sh` to create the extension ZIP in `dist/`. See the [learning guide](docs/LEARNING.md) and [security review notes](docs/SECURITY-REVIEW.md) for the code structure, data access and limits of these checks.

Report issues with your GNOME version, dock extensions and reproduction steps on [GitHub Issues](https://github.com/Monish0711z/Forma-Widgets-GNOME/issues).

## Credits and license

The panel is visually inspired by [Caelestia Shell](https://github.com/caelestia-dots/shell). The desktop shown uses the companion [Monochrome Icon Pack for GNOME](https://github.com/Monish0711z/Monochrome-Icon-Pack-GNOME).

Forma is licensed under [GPL-3.0-or-later](LICENSE). Third-party wallpaper, icons and artwork shown in the demos belong to their respective creators.
