#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077

case "${1:-}" in
  capacity) controller=ai-capacity-staging-install ;;
  sandbox) controller=capacity-sandbox-schema-staging ;;
  *) exit 1 ;;
esac
case "$PASSWORD" in ''|*$'\n'*|*$'\r'*) exit 1 ;; esac
if [[ "${CAPACITY_ACTION:-}" == verify ]]; then
  temp_root="${RUNNER_TEMP:?}"
else
  [[ "$(stat -f -c '%T' /dev/shm)" == tmpfs ]]
  temp_root=/dev/shm
fi
scratch="$(mktemp -d "$temp_root/fanmind-capacity.XXXXXXXX")"
trap 'rm -rf -- "$scratch"' EXIT
trap 'exit 1' HUP INT TERM
export TMPDIR="$scratch"
export PGPASSFILE="$scratch/pgpass"
escaped="${PASSWORD//\\/\\\\}"
escaped="${escaped//:/\\:}"
printf '%s:%s:%s:%s:%s\n' "$PGHOST" "$PGPORT" "$PGDATABASE" "$PGUSER" "$escaped" > "$PGPASSFILE"
unset PASSWORD escaped
node "scripts/operations/$controller.mjs"
