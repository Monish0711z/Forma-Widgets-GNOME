#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
glib-compile-schemas --strict "$project_dir/schemas"
mkdir -p "$project_dir/dist"
# Only runtime modules and the license belong in the review bundle.
extra_sources=()
for module in "$project_dir"/*.js; do
    filename="${module##*/}"
    case "$filename" in extension.js|prefs.js) continue ;; esac
    extra_sources+=("--extra-source=$filename")
done
if [[ ! -f "$project_dir/LICENSE" ]]; then
    echo 'A distribution license must be chosen before building the submission bundle.' >&2
    exit 1
fi
gnome-extensions pack "$project_dir" --force --out-dir="$project_dir/dist" \
    --extra-source=LICENSE "${extra_sources[@]}"
