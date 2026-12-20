# ChatAdmin orders: bounded Staging offer-name repair

Date: 2026-12-20. Source proposal only. The staged catalog was read without writing: the validated length constraint is absent, zero existing names exceed 200 characters, and the other current verifier checks pass. Production was not queried or changed for this repair.

Add one explicitly selected manual mode in the existing Staging workflow. It requires the exact reviewed main commit and its own confirmation, keeps the established non-production target and write guards, and does not change VERIFY, APPLY or the existing REPAIR. Within one bounded transaction it locks the Orders table, checks the current schema and data, adds only the canonical CHECK, and verifies the result before committing. A deviation rejects rather than rewrites existing data.

Local Node tests: 14 passed for the existing runner and the new mode. They do not prove a PostgreSQL execution or a live repair. Independent review, required GitHub checks and authorized Staging execution are outstanding. No database or application configuration has been changed. No deployment triggered by this proposal.

Independent source review blocked the original draft because PostgreSQL inheritance could extend the lock or schema change to other tables. The corrected draft checks the relation before and after the lock, rejects partitioning or inheritance, and uses `ONLY` in lock, row verification and ALTER. Staging readback confirmed a plain table and zero inheritance links. All 15 local tests passed; the correction has not been executed against PostgreSQL. Renewed review and CI remain required.

The five new cases now live in the existing Orders test suite already selected by required FanMind CI. All 15 focused local tests passed again. This test-placement change does not alter the reviewed runner or workflow.
