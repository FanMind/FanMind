# FM-WEB-PUBLIC-PAGES-20261230

- Date: 2026-12-30
- Task: FM-WEB-PUBLIC-PAGES-20261230
- Scope: public page design follow-up, matching tests, English showcase wording, legal page wording in AGB and Zahlungsbedingungen.
- Review: four prepared patches, each with a bt-006 PASS before this branch.
- Owner decision (relayed by the coordinating session, 2026-12-30): the legal text changes are approved; release to GitHub, main and Staging. Production is not approved.
- Boundaries: no migration, database, credential or channel setting change. The three old landing page images stay in the repository. Privacy notice additions and the account deletion correction that were not approved are not part of this branch.
- Verification: exact-head CI.
- Rollback: revert the merge commit and deploy Staging from the resulting main.
- State: SOURCE_PREPARED.
