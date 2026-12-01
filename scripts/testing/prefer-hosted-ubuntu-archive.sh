#!/usr/bin/env bash
set -euo pipefail

mirror_list=/etc/apt/apt-mirrors.txt
regional='http://(azure\.archive|[a-z]{2}-[a-z]+-[0-9]+\.ec2\.archive)\.ubuntu\.com/ubuntu/'
official='https://archive\.ubuntu\.com/ubuntu/'

# Prefer the existing official HTTPS archive on hosted Linux runners. Keep the
# regional mirror as fallback and leave all APT sources and signatures intact.
if [[ "${RUNNER_ENVIRONMENT:-}" == github-hosted && "${RUNNER_OS:-}" == Linux && -r "$mirror_list" ]] &&
  grep -Eq "^$regional[[:space:]]+priority:1\$" "$mirror_list" &&
  grep -Eq "^$official[[:space:]]+priority:2\$" "$mirror_list"; then
  sudo sed -i -E \
    -e "s#^($regional[[:space:]]+priority:)1\$#\\12#" \
    -e "s#^($official[[:space:]]+priority:)2\$#\\11#" \
    "$mirror_list"
fi
