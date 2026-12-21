# Security review notes

These notes are a map for inspecting Forma, not a certificate or a claim that it is free of vulnerabilities or malicious behavior. They describe the source in this repository and should be rechecked against the exact ZIP and revision submitted for review. GNOME Shell extensions run inside the Shell process with the user's privileges.

## Data and access to inspect

| Area | Behavior to verify | Source |
| --- | --- | --- |
| Updates | Forma periodically checks GitHub Releases for marked GitHub installations when update notifications are enabled; opening Forma Studio also checks. An update downloads the selected GitHub release asset only after the user chooses Update; it checks the release checksum, package metadata and a local GitHub-install marker before invoking `gnome-extensions`. | `updateNotify.js`, `updateTransport.js`, `updater.js`, `updateModel.js`, `activate.py` |
| Weather | City suggestions and city lookup send entered text to Open-Meteo; forecasts send selected coordinates. The selected city, coordinates and weather cache are kept in GSettings. | `citySuggestions.js`, `weather.js`, schema |
| Lyrics | For a playing Spotify track, a request to LRCLIB can include title, artist, album and duration. | `lyrics.js`, `lyricsModel.js` |
| Media and artwork | Local MPRIS players are discovered and controlled over the session D-Bus. Artwork can be loaded from a local file or requested from a player-provided HTTPS URL. | `media.js` |
| Wallpaper | Adaptive colors read and analyze the configured local wallpaper or slideshow. Non-local image files are rejected by the analysis code. | `wallpaper.js`, `color.js` |
| Search | Search uses installed-app information, local places, mounts and GTK bookmarks; file queries can go to the GNOME Files search provider over session D-Bus. Selecting a result can launch an app or open a URI. | `pillSearch.js`, `quickActions.js` |
| Performance | Reads CPU, memory, network and device metrics from `/proc` and `/sys`; queries filesystem capacity and may run `nvidia-smi` to obtain NVIDIA metrics. | `performance.js`, `fileIO.js` |
| Settings and files | Notes, reminders, weather settings and other preferences are stored in GSettings. Theme import and export read or write the file chosen in the preferences dialog. | `prefs.js`, schema |
| Desktop integration | The panel uses Shell APIs, window and workspace information, notifications and native panel controls. These are sensitive interfaces to inspect for correct ownership and cleanup. | `extension.js`, `panel.js`, `panelPages.js`, `nativePanel.js` |

Network requests reveal the client's network address to the receiving service or intermediaries as with ordinary HTTPS traffic. Forma does not use IP-based geolocation to select a city. External services and player-provided artwork hosts have their own privacy practices.

## Evidence and limits

`bash qa/check.sh` exercises syntax, model behavior, asynchronous I/O and bundle contents. The optional isolated Shell interaction test in [the learning guide](LEARNING.md) exercises interface and cleanup behavior. The build script explicitly lists runtime modules and the license; `qa/check-bundle.py` checks the resulting archive. These checks can catch certain regressions, but they do not prove absence of vulnerabilities, establish the safety of third-party services, or replace an independent code review.

For a reproducible review, record the exact commit or source snapshot, SHA-256 hash of the submitted ZIP, GNOME version, test commands and results. A hash identifies an artifact; it is not proof of its safety. Avoid publishing personal paths, city names, logs or screenshots without checking them first. If the source has uncommitted changes, a commit ID alone does not identify the ZIP's contents.

No independent security audit or certification is claimed here. Report a possible security issue privately to the maintainer where possible; avoid posting exploit details publicly before the issue can be investigated.

## Optional request to a reviewer

Adapt this message to the facts of the submission; do not claim a level of understanding or testing that has not occurred:

> Forma was developed with AI assistance and human direction. The repository includes a learning guide, a map of its data access and the checks used for the submitted build. Could you identify any specific code, security or maintainability concerns that need attention, and clarify what would be required for a subsequent review? We understand that your review is not a guarantee that the extension is bug-free or fully secure.
