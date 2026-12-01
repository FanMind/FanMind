#!/usr/bin/env bash
set -euo pipefail

mirror_list=/etc/apt/apt-mirrors.txt
# GitHub's Ubuntu runners prefer the regional HTTP mirror. Keep every existing
# mirror and signature check, but move the official HTTPS archive ahead of it.
if [[ "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux && -r "$mirror_list" ]] &&
  grep -Eq '^http://azure\.archive\.ubuntu\.com/ubuntu/[[:space:]]+priority:1$' "$mirror_list" &&
  grep -Eq '^https://archive\.ubuntu\.com/ubuntu/[[:space:]]+priority:2$' "$mirror_list"; then
  sudo sed -i -E \
    -e 's#^(http://azure\.archive\.ubuntu\.com/ubuntu/[[:space:]]+priority:)1$#\12#' \
    -e 's#^(https://archive\.ubuntu\.com/ubuntu/[[:space:]]+priority:)2$#\11#' \
    "$mirror_list"
fi

# Both hosted suites use default headless Chromium without a browser channel.
exec ./node_modules/.bin/playwright install --with-deps --only-shell chromium
