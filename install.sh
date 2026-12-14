#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
glib-compile-schemas --strict "$project_dir/schemas"
gnome-extensions pack "$project_dir" --force --out-dir="$project_dir" --extra-source=citySuggestions.js --extra-source=model.js --extra-source=pillModel.js --extra-source=pillSearch.js --extra-source=nativePanel.js --extra-source=panel.js --extra-source=panelViews.js --extra-source=performance.js --extra-source=performanceView.js --extra-source=metricsModel.js --extra-source=lyrics.js --extra-source=lyricsModel.js --extra-source=glass.js --extra-source=art.js --extra-source=views.js --extra-source=weather.js --extra-source=color.js --extra-source=wallpaper.js --extra-source=media.js --extra-source=mediaView.js
gnome-extensions install --force "$project_dir/forma-widgets@forma.desktop.shell-extension.zip"
python3 "$project_dir/activate.py"
