#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
glib-compile-schemas --strict "$project_dir/schemas"
output="${1:-$project_dir/dist}"
mkdir -p "$output"
# Only runtime modules and the license belong in the review bundle.
extra_sources=()
# An unrelated local JavaScript file must never ship just because it is here.
modules=(
    art citySuggestions color fileIO glass landscape lyrics lyricsModel media mediaView
    metricsModel model nativePanel panel panelPages panelViews performance performanceView
    pillModel pillSearch quickActions updateModel updateNotify updateTransport updater views wallpaper weather
)
for module in "${modules[@]}"; do
    extra_sources+=("--extra-source=$module.js")
done
if [[ ! -f "$project_dir/LICENSE" ]]; then
    echo 'A distribution license must be chosen before building the submission bundle.' >&2
    exit 1
fi
gnome-extensions pack "$project_dir" --force --out-dir="$output" \
    --extra-source=LICENSE "${extra_sources[@]}"
