<div align="center">

# Forma · Material Widgets for GNOME

**A desktop that comes together.**

Independent widgets, a shared dashboard, and a compact pill that follows your day.
Wallpaper-inspired colors, translucent surfaces, and native GNOME controls.

![GNOME Shell 51](https://img.shields.io/badge/GNOME_Shell-51-99c1f1)
![Version 39](https://img.shields.io/badge/version-39-c4b5fd)

[Install](#install) · [Desktop widgets](#desktop-widgets) · [Widget panel](#widget-panel) · [Adaptive pill](#adaptive-pill) · [Monochrome icons](https://github.com/Monish0711z/Monochrome-Icon-Pack-GNOME)

![Forma dashboard with weather, clock, calendar and media](docs/screenshots/dashboard.png)

</div>

Forma is a native GNOME Shell extension. Use its widgets individually across your desktop, or bring them together in a top-center panel with Dashboard and Performance views. The collapsed pill gives you time, weather, search, workspace switching and access to available system indicators.

## Design inspiration

Forma's widget panel takes visual inspiration from [Caelestia Shell](https://github.com/caelestia-dots/shell), especially its dashboard and coordinated Material-style surfaces. Thank you to the Caelestia contributors for the design inspiration. Forma brings its own widget and panel implementation to GNOME Shell.

## Desktop widgets

![Digital clock, calendar and weather forecast](docs/screenshots/desktop-widgets.png)

- Analog and digital clocks, calendar, weather with a three-day forecast, focus timer, notes and system information.
- Wallpaper-derived colors and adjustable shapes, transparency and blur.
- Grid placement with spacing checks to keep widgets from overlapping.
- Direct resizing through handles on each widget's edges and corners.
- Per-widget reset controls in Forma Studio.

Open the Forma tray menu and enable **Arrange widgets** to drag widgets between grid positions. Enable **Resize widgets** to reveal the resize borders, then drag an edge or corner. Turn the editing mode off when finished. Right-click a widget for its options, or open **Forma Studio** for the full settings.

Double-click a desktop calendar to switch between its calendar and media faces. In the merged panel, the calendar stays on its date view and playback controls have their own tile.

![Calendar media face with album art and playback controls](docs/screenshots/media-widget.png)

## Widget panel

Enable **Merge widgets into panel** in the tray menu or Forma Studio. The widgets share a top-center panel that uses wallpaper colors and a blurred backdrop.

**Dashboard** brings together weather, clock, calendar and media. Widgets included in the panel can be changed through their right-click menu. **Performance** provides a separate hardware view with circular utilization gauges, memory and GPU information, temperatures, network traffic and storage usage.

![Performance view with CPU, memory, GPU, temperatures, network and storage](docs/screenshots/performance.png)

Hardware readings depend on the sensors and drivers exposed by your system. Unsupported metrics may be unavailable.

The available GNOME top-bar controls integrate into the panel, with the duplicate clock hidden. GNOME’s top bar stays in its original container so docks retain stable layout geometry. Controls return to the native bar for the Activities overview. Quick Settings keeps its native popup appearance. When a dock such as Dhruva already integrates the system controls, Forma leaves those controls in the dock. Dashboard and Performance share the same panel integration.

## Adaptive pill

![Collapsed pill with time, weather, search and workspace controls](docs/screenshots/pill.png)

Hover over the pill to expand its information, then click it to open the panel. The panel hides automatically when the pointer leaves. Fullscreen applications suppress the panel and its input targets, including at the top edge.

- Time and weather in the resting state.
- A live search dropdown for installed apps, common folders, bookmarks and mounted drives, with a GNOME search fallback.
- An active-workspace dash and dots. Click to open Activities, or scroll to switch workspaces.
- Focus countdown and the next saved reminder.
- Album artwork and available Spotify lyrics while music plays.
- Occasional greetings when idle.

The compact pill keeps a translucent gradient behind the workspace and system controls across wallpapers. A faint outline wraps the pill on light backgrounds.

![Music pill with circular artwork and a lyric line](docs/screenshots/music-pill.png)

With Dash to Dock active, the pill expands into a full-width bar with square corners when a window touches it or maximizes on the primary display. The bar keeps GNOME’s system controls and reserved top space. Click the time and weather to open Forma’s month calendar and recent notifications. Type in the adjacent search field for apps, places, and files. File results use GNOME Files’ search provider and respect GNOME’s search settings. The pill returns to its compact shape when the window moves away.

Widgets and the pill are included in workspace previews and switching animations. Native desktop stacking keeps application windows above the widget surfaces.

## Install

### Extension Manager

Install Forma from source using the steps below. Availability through Extension Manager depends on GNOME Extensions approval.

### From source

Forma currently targets **GNOME Shell 51**. Other Shell versions are not declared supported. You need GNOME's extension tools, GLib schema tools, Python 3 with PyGObject, GTK 4/libadwaita, and the GNOME Shell runtime libraries including libsoup 3.

```bash
git clone https://github.com/Monish0711z/Forma-Widgets-GNOME.git
cd Forma-Widgets-GNOME
bash install.sh
```

**Log out and back in after installing or updating.** GNOME caches extension JavaScript during a session. Open **Forma Studio** from the app launcher afterward, or use the Forma grid icon in the tray.

Installation is local to your user account. The installer compiles the settings schema, packages and installs the extension, adds Forma to the enabled extension list, and creates the Forma Studio launcher. It requires no administrator privileges.

To update, pull the latest source and run the installer again. The installer replaces earlier Forma identifiers in the enabled extension list. The settings schema stays the same, preserving your widget layout, notes, focus timer and other preferences.

```bash
git pull --ff-only
bash install.sh
```

To disable or remove the extension, use GNOME Extensions or run the following commands. Disabling keeps your saved settings.

```bash
gnome-extensions disable forma-widgets@forma.desktop
# Optional removal
gnome-extensions uninstall forma-widgets@forma.desktop
```

The installer also creates `~/.local/share/applications/forma-studio.desktop`, which can be removed after uninstalling.

## Pair it with Monochrome

The screenshots use [Monochrome Icon Pack GNOME](https://github.com/Monish0711z/Monochrome-Icon-Pack-GNOME), a companion project with wallpaper-aware colors, seven icon shapes and a native customizer. Install it separately to coordinate the icons with your widgets. Forma works independently of the icon pack.

## Forma with Dhruva Dock

[Dhruva](https://github.com/NarkAgni/dhruva), created by [NarkAgni](https://github.com/NarkAgni) and its contributors, is the dock shown below. Thank you to the Dhruva project for its customizable GNOME dock and panel integration.

With Dhruva's panel mode enabled, the dock holds the workspace indicator, app launchers, tray, Quick Settings and clock. Forma keeps its compact pill at the top of the screen, with time, weather, search and workspace controls.

![Forma's collapsed pill above Dhruva Dock with integrated system controls](docs/screenshots/dhruva-pill.png)

Click Forma's pill to open Dashboard. Weather, the widget clock, calendar and media appear in the floating panel, while the system controls stay in Dhruva at the bottom. The panel header keeps Dashboard, Performance and the close button.

![Forma Dashboard open above Dhruva Dock, with system controls retained in the dock](docs/screenshots/dhruva-dashboard.png)

To try this layout, [install Dhruva](https://extensions.gnome.org/extension/9495/dhruva/), enable its panel mode in the dock preferences, and enable **Merge widgets into panel** in Forma Studio. Dock placement, theme and spacing are customized separately in Dhruva. Dhruva is a separate project and an optional companion to Forma.

## Data and services

Weather uses [Open-Meteo](https://open-meteo.com/). Your selected city is sent for geocoding, then its coordinates are used for the forecast. Forma does not use device or IP geolocation. In Forma Studio, type at least two characters in the city field to see suggestions with region and country. Select a result to save that specific city and its coordinates, or apply a manually typed city. Suggestions send the typed search text to Open-Meteo after a short pause. No IP geolocation or device location detection is used.

Media information comes from local MPRIS players. Artwork may be fetched from the HTTPS URL supplied by a player. Spotify lyrics are requested from [LRCLIB](https://lrclib.net/) using track metadata. No Spotify account connection or API key is required. Lyrics availability varies by track. Focus settings, notes and reminders are stored locally in GNOME settings. The expanded bar reads notifications from the current GNOME session and sends file searches to the local GNOME Files provider over D-Bus.

The published screenshots hide city labels for privacy. Their remaining contents are retained. Wallpaper, application icons and album artwork shown in screenshots belong to their respective creators and are not supplied as reusable assets by this project.

## Development

The extension is written in JavaScript with GNOME's GJS runtime. `extension.js` manages desktop widgets, `panel.js` renders the panel and pill, and `nativePanel.js` manages GNOME top-bar integration. Settings live in `schemas/`, with the preferences interface in `prefs.js`.

Run the model checks with Node.js, then validate the settings schema.

```bash
node qa/model.mjs
node qa/pill.mjs
node qa/color.mjs
node qa/data.mjs
gjs -m qa/async-io.js
glib-compile-schemas --strict --dry-run schemas
```

Build an upload bundle without installing or changing desktop settings with the following command.

```bash
bash build.sh
```

The resulting file is `dist/forma-widgets@forma.desktop.shell-extension.zip`. It contains the runtime modules, settings schema and GPL license. Screenshots, test output, installer scripts and personal settings are excluded. Upload that ZIP on the [GNOME Extensions submission page](https://extensions.gnome.org/upload/). Approval is required before the extension becomes available through Extension Manager.

To test the actual bundle in the isolated compositor, run the following command.

```bash
dbus-run-session -- python3 qa/run.py --panel-interaction --bundle dist/forma-widgets@forma.desktop.shell-extension.zip
```

`qa/run.py` provides an isolated GNOME compositor harness for integration testing. It needs GNOME Shell 51, Python GI bindings, and session D-Bus access. It does not operate your normal desktop session. Some optional dock checks require Dhruva to be installed locally.

Report problems through [GitHub Issues](https://github.com/Monish0711z/Forma-Widgets-GNOME/issues), including your GNOME version, dock extensions, reproduction steps and a screenshot with personal details removed.

## License

Forma's source code is licensed under the [GNU General Public License, version 3 or any later version (GPL-3.0-or-later)](LICENSE).

Copyright © 2026 Monish0711z and Forma contributors.

You may redistribute and modify Forma under those terms. It is provided without warranty. The license does not grant rights to third-party wallpaper, application icons, album artwork or other third-party content visible in the screenshots. Those remain the property of their respective creators.
