#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
bash "$project_dir/build.sh"
gnome-extensions install --force "$project_dir/dist/forma-widgets@forma.desktop.shell-extension.zip"
python3 "$project_dir/activate.py"
