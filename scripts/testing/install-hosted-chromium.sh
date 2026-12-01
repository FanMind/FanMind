#!/usr/bin/env bash
set -euo pipefail

bash scripts/testing/prefer-hosted-ubuntu-archive.sh
# Both hosted suites use default headless Chromium without a browser channel.
exec ./node_modules/.bin/playwright install --with-deps --only-shell chromium
