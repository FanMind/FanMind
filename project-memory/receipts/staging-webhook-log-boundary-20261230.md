# Staging webhook log boundary source

Date: 2026-12-30
Task: FM-STAGING-WEBHOOK-LOG-BOUNDARY-20261230
Risk: R3; source preparation, not executed.

Scope: one manual workflow and one insert script that add the three reviewed webhook locations to `/etc/nginx/sites-available/fanmind-staging`. Production shares the host. The nginx reload applies to the whole service, but no Production nginx file is written.

Owner approval: on 2026-12-30 Bernd approved installing the finished, reviewed setting once on the shared server, with backup and automatic rollback. No other Production step is covered.

Implementation evidence: commit `11be26843553410a0654ff4c59325064707b1ef8` on baseline `607babde88c2e757d16d9a205f7204302f53d13f`; focused tests 8 of 8. The follow-up commit adds the Owner actor binding and this receipt.

Countercheck evidence, separate from the implementer:
- Quality review: the original workflow step ran against real nginx in an isolated container with substitute sudo and systemctl. Seven forced failures after the install restored the previous file and ended red. Unexpected structures changed nothing.
- Security review: pass for the source; the missing actor binding was its one medium finding and is now fixed.
- A reconstruction of the last evidenced host file (provisioned 2026-08-14, media upload block added 2026-11-14) is rejected by the verifier before the insert and valid after it. It is a reconstruction, not a host read.

Rollback: automatic after any failure following the install; otherwise the run-bound backup named in the job output, as described in `docs/operations/STAGING_PROVISIONING.md`.

State: SOURCE_PREPARED_NOT_EXECUTED. The real host file, host sudo rules and the live run remain unverified. Never infer host installation from this document, a merge or local tests.

## Execution, 2026-12-30

State: STAGING_EXECUTED. Run 52770944857 on main `3a5ceb964b3bb253808c0d27a21172954280e199` finished successfully: `STAGING_WEBHOOK_LOG_BOUNDARY=installed`, `WEBHOOK_PROBE_LOG_HITS=0`, `OLD_VERIFY_TOKEN_LOG_LINES=0`. Independent check after the run: Production still reported release `bb799466d2c235195fedcb4d80568f9f0bd56969` and responded. This section supersedes the not-executed state above. The Owner approval was for one run and is consumed.
