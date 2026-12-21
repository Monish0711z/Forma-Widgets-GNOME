# Learning and maintaining Forma

Forma was developed with AI assistance and human direction. This guide is a starting point for understanding the code, not a substitute for reading, testing and maintaining it. The maintainer remains responsible for changes and reviewer responses.

## How it fits together

GNOME Shell extensions run inside the Shell process. An error or slow operation can affect the desktop, so read the [GNOME extension guide](https://gjs.guide/extensions/overview/architecture.html) and [review guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html) alongside this code.

1. Start with `metadata.json`, the settings schema in `schemas/`, and `extension.js`. Trace `enable()` and `disable()`: follow how services, signals, timers and actors are created and cleaned up.
2. Read `model.js` for widget settings, placement and geometry; read `prefs.js` for Forma Studio. Settings persist through GSettings.
3. Follow `panel.js`, `panelPages.js`, `panelViews.js` and `nativePanel.js` to understand the pill, dashboard, panel views and GNOME top-bar integration. Test changes with the actual dock configurations you support.
4. Read `wallpaper.js` and `color.js` for local wallpaper analysis and adaptive colors. `glass.js` handles the rounded glass surfaces.
5. Review `weather.js`, `citySuggestions.js`, `media.js`, `lyrics.js`, `performance.js` and `pillSearch.js` for services and their access to network, files, system metrics and D-Bus. See [Security review notes](SECURITY-REVIEW.md) for the relevant boundaries.
6. Read the corresponding checks in `qa/` and follow a user action from the interface through to its service and cleanup path. Explain each change in your own words before submitting it.

## Verify changes

From the repository root, run:

```bash
bash qa/check.sh
```

This checks JavaScript syntax and model behavior, runs asynchronous I/O checks, builds a test extension ZIP and verifies its expected contents. It requires the project tools described in the README, plus Node.js and GJS. The checks do not establish that the extension is secure or bug-free.

For a GNOME Shell 51 environment with a working D-Bus and headless Shell, the project also provides an isolated interaction test:

```bash
dbus-run-session -- python3 qa/run.py --panel-interaction --bundle dist/local-test/forma-widgets@forma.desktop.shell-extension.zip
```

The harness starts a separate test Shell with temporary settings and enables Shell unsafe mode in that test session for automation. It depends on the local GNOME setup and its library paths; it is not an independent security audit. Review the harness before running it. It writes screenshots and a Shell log under `qa/`.

For changes that affect dock behavior, verify the relevant dock and maximized-window interactions on a real desktop too. Automated checks cannot cover every GNOME version, extension combination, display setup or network response.

## Before a submission

Review the exact ZIP being submitted, the applicable GNOME rules and any reviewer feedback. Describe AI assistance accurately, respond to specific findings, and make claims about understanding, testing and maintenance only when they are true. If a question requires more experience, ask a GNOME developer for help rather than guessing.
