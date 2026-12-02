# Staging private database and role backup

One Owner-authorized operation for Staging `vshyhvgcmrlagvfnvomc` and Web
release `c3746dc9554e428e2229319258b1858266d6b982`. The #1559 pilot exhausted
its harmless slots and is retired. Open #1558 does not authorize or offer
database backup dispatch. The existing Production worker stays outside
this scope.

This source preparation adds a protected Staging-only entry point to the existing
runner, existing DB secret bindings and age/checksum tooling. Runtime prerequisites
are the Staging host's private storage and existing age recipient bindings. Scope,
single use, failure handling and protected approval handoff are documented in
`docs/operations/STAGING_PRIVATE_DATABASE_BACKUP.md`.

Restore is tracked in #874 and Exoscale #1205176. The earlier database postcheck
remains accepted for its artifact. A fresh eligible Restore and verified private
backup remain open. No backup execution, runner change, Restore or install is
claimed by this source receipt.
