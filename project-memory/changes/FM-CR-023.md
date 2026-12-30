# FM-CR-023 — Channel dialog no longer claims insights storage while insights are off

- Date: 2026-12-30
- Status: IMPLEMENTED (not deployed)
- Source: owner-directed release preparation.
- Risk: R1, presentation text only.
- Change: the `/channels` connect dialog hides the insights/own-posts storage sentences (DE/EN) while `insightsPermissions` is false; with the switch on the previous texts return.
- Evidence: `tests/app-unfinished-hidden.test.mjs`; independent local QA PASS.
- Recovery: revert the commit.
