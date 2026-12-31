# Test fixes: Windows path resolution and Instagram permission merge

- Date: 2026-12-31
- Scope: tests only. No application, workflow, database or configuration change.
- `tests/confirmed-chat-learning-deletion-verification.test.mjs`: the installed Linux path is resolved with `posix.resolve`, so the check no longer depends on the host path style.
- `tests/instagram-login.cases.mjs`: runs the real callback route and `upsertMetaSocialConnection` together and checks that a second permission approval keeps the stored scopes, and that rows of another account or workspace are not merged. Provider and database are synthetic.
- State: source tests only; nothing deployed, no provider or database was contacted.
- Rollback: revert the commit.
