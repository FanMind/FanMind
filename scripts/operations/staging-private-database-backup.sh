#!/usr/bin/env bash
set +x
set -Eeuo pipefail
umask 077
export PATH=/usr/bin:/bin
unset CDPATH

readonly project=vshyhvgcmrlagvfnvomc
readonly release=c3746dc9554e428e2229319258b1858266d6b982
readonly root=/var/backups/fanmind-staging
readonly recipient=/etc/fanmind-staging/backup-recipient.txt
readonly order="$root/owner-20261201-c3746dc"
readonly pg=/usr/lib/postgresql/17/bin

phase=preflight
scratch=''
cleanup() {
  local result=$?
  if [[ -n "$scratch" ]]; then rm -rf -- "$scratch"; fi
  if (( result != 0 )); then printf 'STAGING_PRIVATE_BACKUP=BLOCKED_%s\n' "$phase" >&3; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
# Tool errors can include connection context and role names. Report fixed markers only.
exec 3>&2 2>/dev/null

[[ "${GITHUB_REPOSITORY:-}" == FanMind/FanMind && "${GITHUB_REPOSITORY_ID:-}" == 1259448985 ]]
[[ "${GITHUB_REF:-}" == refs/heads/main && "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ]]
[[ "${GITHUB_ACTOR_ID:-}" == 270165082 && "${GITHUB_RUN_ATTEMPT:-}" == 1 ]]
[[ "${GITHUB_RUN_ID:-}" =~ ^[1-9][0-9]*$ ]]
[[ "${CONTROLLER_COMMIT:-}" =~ ^[0-9a-f]{40}$ && "$CONTROLLER_COMMIT" == "${GITHUB_SHA:-}" ]]
[[ "${GITHUB_WORKFLOW_REF:-}" == FanMind/FanMind/.github/workflows/staging-private-database-backup.yml@refs/heads/main ]]
[[ "${GITHUB_WORKFLOW_SHA:-}" == "$CONTROLLER_COMMIT" ]]
[[ "${EXPECTED_LIVE:-}" == "$release" && "${SOURCE_PROJECT:-}" == "$project" ]]
[[ "${SOURCE_URL:-}" == "https://$project.supabase.co" ]]
[[ "${SOURCE_HOST:-}" =~ ^aws-[a-z0-9-]+\.pooler\.supabase\.com$ ]]
[[ -n "${SOURCE_PASSWORD:-}" && "$SOURCE_PASSWORD" != *$'\n'* && "$SOURCE_PASSWORD" != *$'\r'* ]]
export -n SOURCE_PASSWORD
[[ "$(git rev-parse HEAD)" == "$CONTROLLER_COMMIT" ]]
[[ "$(stat -c '%u:%a' /var/backups)" =~ ^0:(700|710|750|755)$ ]]
[[ "$(stat -c '%F:%u:%a' "$root")" == "directory:$EUID:700" && "$(realpath "$root")" == "$root" ]]
[[ "$(realpath "$recipient")" == "$recipient" && -f "$recipient" && -r "$recipient" ]]
[[ "$(stat -c '%u' "$recipient")" == 0 && "$(stat -c '%a' "$recipient")" =~ ^(400|440|444|600|640|644)$ ]]
[[ "$(stat -c '%u:%a' /etc/fanmind-staging)" =~ ^0:(700|710|750|755)$ ]]
[[ "$(stat -f -c '%T' /dev/shm)" == tmpfs ]]
for client in pg_dump pg_dumpall pg_restore; do [[ -x "$pg/$client" ]]; done
command -v age >/dev/null
command -v node >/dev/null

read_https() {
  env -i PATH="$PATH" curl -q --fail --silent --proto '=https' --tlsv1.2 --max-time 15 "$1"
}

check_staging() {
  read_https https://staging.fanmind.ch/api/version |
    jq -e --arg sha "$release" '.application == "fanmind" and .runtimeEnvironment == "staging" and .releaseCommit == $sha' >/dev/null
}

read_https https://api.github.com/repos/FanMind/FanMind/branches/main |
  jq -e --arg sha "$CONTROLLER_COMMIT" '.protected == true and .commit.sha == $sha' >/dev/null
check_staging

phase=restore
restore_attempt="$(node scripts/operations/ai-capacity-staging-install.mjs --check-restore)"
[[ "$restore_attempt" =~ ^[1-9][0-9]*$ ]]
unset GITHUB_TOKEN
read_https https://api.github.com/repos/FanMind/FanMind/branches/main |
  jq -e --arg sha "$CONTROLLER_COMMIT" '.protected == true and .commit.sha == $sha' >/dev/null
check_staging

phase=claim
# An interrupted claim remains visible and blocks another export. Reconcile it privately.
mkdir -- "$order"
sync -f "$root"
scratch="$(mktemp -d /dev/shm/fanmind-staging-backup.XXXXXXXX)"
escaped="${SOURCE_PASSWORD//\\/\\\\}"
escaped="${escaped//:/\\:}"
printf '%s:5432:postgres:postgres.%s:%s\n' "$SOURCE_HOST" "$project" "$escaped" > "$scratch/pgpass"
unset SOURCE_PASSWORD escaped

run_pg() {
  local command=$1
  shift
  env -i PATH="$PATH" LC_ALL=C PGAPPNAME=fanmind-staging-private-backup \
    PGCONNECT_TIMEOUT=10 PGSSLMODE=verify-full PGGSSENCMODE=disable \
    PGPASSFILE="$scratch/pgpass" PGSSLROOTCERT="$PWD/config/certificates/supabase-root-2021-ca.crt" \
    PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=600000' \
    "$pg/$command" --no-password --host "$SOURCE_HOST" --port 5432 --username "postgres.$project" "$@"
}

phase=database
run_pg pg_dump --format=custom --lock-wait-timeout=5s --file "$scratch/database.dump" postgres
"$pg/pg_restore" --list "$scratch/database.dump" > "$scratch/toc"
grep -Eq ' ACL ' "$scratch/toc"
grep -Eq ' DEFAULT ACL ' "$scratch/toc"
"$pg/pg_restore" --file=/dev/null "$scratch/database.dump"

phase=roles
run_pg pg_dumpall --roles-only --no-role-passwords --database postgres --file "$scratch/roles.sql"
grep -Eq '^CREATE ROLE ' "$scratch/roles.sql"
grep -Eq '^-- PostgreSQL database cluster dump complete' "$scratch/roles.sql"

phase=encrypt
check_staging
for entry in database.dump roles.sql; do
  age -R "$recipient" -o "$order/$entry.age" "$scratch/$entry"
  rm -- "$scratch/$entry"
  (
    cd "$order"
    sha256sum -- "$entry.age" > "$entry.age.sha256"
  )
  node --input-type=module -e '
    import { verifyChecksumPair } from "./scripts/operations/verify-backup-artifact.mjs";
    await verifyChecksumPair(process.argv[1]);
  ' "$order/$entry.age"
done

phase=cleanup
rm -rf -- "$scratch"
[[ ! -e "$scratch" && ! -L "$scratch" ]]
scratch=''

phase=receipt
check_staging
read -r db_sha _ < "$order/database.dump.age.sha256"
read -r roles_sha _ < "$order/roles.sql.age.sha256"
jq -cn --arg project "$project" --arg commit "$release" --arg database "$db_sha" \
  --arg roles "$roles_sha" --arg controller "$CONTROLLER_COMMIT" --arg run "$GITHUB_RUN_ID" \
  --arg restore "$REVIEWED_RESTORE_RUN_ID" --argjson attempt "$restore_attempt" \
  --arg nonce "$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')" \
  --arg verified "$(date -u +%FT%TZ)" \
  '{version:1,project:$project,release_commit:$commit,database_sha256:$database,roles_sha256:$roles,verified_at:$verified,controller_commit:$controller,github_run_id:$run,restore_run_id:$restore,restore_attempt:$attempt,nonce:$nonce}' \
  > "$order/backup-receipt.json.pending"
sync -f "$order"
mv -- "$order/backup-receipt.json.pending" "$order/backup-receipt.json"
sync -f "$order"
# Publish an opaque commitment to the sealed receipt, never an archive digest.
read -r receipt_commitment _ < <(sha256sum -- "$order/backup-receipt.json")
[[ "$receipt_commitment" =~ ^[a-f0-9]{64}$ ]]
printf '::notice file=scripts/operations/staging-private-database-backup.sh,title=FanMind private backup commitment::%s\n' "$receipt_commitment"
printf 'STAGING_PRIVATE_BACKUP=VERIFIED\n'
