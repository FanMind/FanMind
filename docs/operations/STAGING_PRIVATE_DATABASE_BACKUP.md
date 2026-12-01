# Private Staging database and role backup

Scope is the single Owner-authorized backup for Supabase project
`vshyhvgcmrlagvfnvomc` while Staging serves
`c3746dc9554e428e2229319258b1858266d6b982`. A separately reviewed controller
commit can reach Main without a Web rollout. The protected workflow uses
the existing Staging runner, environment, session pooler credentials and
shared deployment concurrency group. It has no scheduled trigger.

## Operator handoff

The authorized Staging host administrator binds the runner service account
to the existing private backup storage at `/var/backups/fanmind-staging`
(directory owner is the runner service account, mode 0700). The existing
FanMind age public recipient, matched against the existing recoverable key, is supplied through the root-owned file
`/etc/fanmind-staging/backup-recipient.txt`. The corresponding private key
stays with the existing backup custody. Use existing storage and access
boundaries. Verify both local bindings and the PostgreSQL 17, age, jq and
Node tools on the existing Staging host before dispatch. Production's worker, queue, credentials, timers and
archive prefix are outside this action.

After the controller has passed review and reached protected Main, the
existing workflow operator account `Bernds-tech` can dispatch it with that
exact controller SHA and the Owner-authorized Staging release above. The
workflow reads the existing protected Staging database settings. It validates
the live release and uses a read-only PostgreSQL session with verified TLS,
retains ownership and ACLs in the database archive, and exports roles without
password hashes. Plaintext and the passfile are temporary in private tmpfs.
The existing age and checksum tooling writes and checks two encrypted pairs.
The verified receipt remains on the host. Actions output is a fixed status
marker.

The fixed directory `owner-20261201-c3746dc` is the create-once claim. If it
exists after an ambiguous run, inspect the receipt and encrypted pairs in
place. An incomplete claim requires private reconciliation of the archive pairs and
any surviving `/dev/shm/fanmind-staging-backup.*` directory by the operator
before any further export. A terminated runner may leave its volatile files
until the operator removes them or the host reboots. An Actions rerun cannot authorize another backup.

## Capacity handoff and Restore

The private backup receipt binds the release, controller and run to both
archive digests and their verification time. For the existing Capacity
installer, combine those verified digests with the successful eligible
Restore run ID and verification time in its existing seven-field private
format. Check freshness within 24 hours and 30 days respectively. Keep the
separate installation approval and exact Main/Staging checks.

The existing Restore workflow authenticates its isolated host and approved
one-job runners. A replacement needs the same separate Postgres and network
boundaries, scoped runner policy, key custody and target-specific review. The
hosted synthetic PostgreSQL tests only accept generated test data. Provider
project restore does not meet the currently reviewed workflow contract.
Continue the existing recovery ticket. No duplicate data restore is needed
for the older already-accepted backup artifact.
