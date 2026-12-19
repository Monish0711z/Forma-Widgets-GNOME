<div align="center">

<img src="docs/branding/forma-logo.png" alt="Forma logo" width="128">

# Forma

**Material widgets for a desktop that feels like yours.**

Wallpaper-inspired widgets, a shared dashboard and a pill for the essentials.

![GNOME Shell 51](https://img.shields.io/badge/GNOME%20Shell-51-8b9cdb?style=flat-square) ![GPL 3.0 or later](https://img.shields.io/badge/license-GPL--3.0--or--later-b5a7dd?style=flat-square)

[Install](#install) · [Features](#features) · [Dhruva Dock](#dhruva-dock) · [Privacy](#privacy)

</div>

## See Forma in action

**Panel and its four views**

https://github.com/user-attachments/assets/0365e725-8193-43ec-8885-8f6e38feeda6

**Desktop widgets and pill search**

https://github.com/user-attachments/assets/c7c0c165-d1bf-464d-a688-b67d99f2d4fa

## Features

- **Desktop widgets** for clocks, calendar, weather, focus, notes and system information. Arrange them on a grid and resize them directly.
- **Dashboard** combines selected widgets with weather, calendar and media. The panel adapts its colors and blur to your wallpaper.
- **Plan** brings together focus sessions and local reminders. **Spaces** lets you switch workspaces and activate windows. **Performance** shows available CPU, memory, GPU, network, storage and temperature readings.
- **Pill** gives you time, weather, search, workspace controls, media and reminders. Search supports apps, places and available files. Try `focus` or `remind 20m Stretch`.
- **Dock integration** keeps GNOME system controls accessible. With Dash to Dock, Forma expands across the top when a window reaches the pill or is maximized. The time and weather popup includes a calendar and dismissible notifications.

Open the Forma menu to arrange or resize widgets, merge them into the panel, or open Forma Studio. Right-click a widget for its options.

## Install

Forma targets **GNOME Shell 51**. Install from source with GNOME extension tools, GLib schema tools, Python 3 with PyGObject, GTK 4, libadwaita and libsoup 3 available.

```bash
git clone https://github.com/Monish0711z/Forma-Widgets-GNOME.git
cd Forma-Widgets-GNOME
bash install.sh
```

Log out and back in after installation or updates. Open Forma Studio from the app launcher or the Forma tray menu. Extension Manager availability depends on GNOME Extensions review.

## Dhruva Dock

[Dhruva Dock](https://github.com/NarkAgni/dhruva), by NarkAgni and contributors, can hold the workspace indicator, app launchers and system controls while Forma keeps its pill above the desktop. Enable Dhruva's panel mode and Forma's **Merge widgets into panel** option.

Watch Forma with Dhruva Dock

https://github.com/user-attachments/assets/033ec8e8-16ff-407c-9bd8-11077d71b8bf

## Privacy

Weather searches send the entered city to [Open-Meteo](https://open-meteo.com/) and forecast requests use the selected coordinates. Forma does not use IP or device geolocation. Reminders, notes and focus settings remain in local GNOME settings.

Media controls use local MPRIS players. Player artwork may be fetched from its HTTPS address. Spotify lyrics use track information to query [LRCLIB](https://lrclib.net/). File searches use GNOME Files' local search provider when enabled.

## Development

Run `bash qa/check.sh` for syntax, model, schema and bundle checks. Run `bash build.sh` to create the extension ZIP in `dist/`.

Report issues with your GNOME version, dock extensions and reproduction steps on [GitHub Issues](https://github.com/Monish0711z/Forma-Widgets-GNOME/issues).

## Credits and license

The panel is visually inspired by [Caelestia Shell](https://github.com/caelestia-dots/shell). The desktop shown uses the companion [Monochrome Icon Pack for GNOME](https://github.com/Monish0711z/Monochrome-Icon-Pack-GNOME).

Forma is licensed under [GPL-3.0-or-later](LICENSE). Third-party wallpaper, icons and artwork shown in the demos belong to their respective creators.
