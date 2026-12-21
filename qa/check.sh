#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for module in *.js; do node --check "$module"; done
for suite in qa/*.mjs; do node "$suite"; done
gjs -m qa/async-io.js
gjs -m qa/updater-integration.js
gjs -m qa/update-notify.js
glib-compile-schemas --strict schemas
GSETTINGS_BACKEND=memory gjs -m qa/defaults.js
bash build.sh dist/local-test
python3 qa/check-bundle.py dist/local-test/forma-widgets@forma.desktop.shell-extension.zip
