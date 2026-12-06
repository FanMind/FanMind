# Creator transition workflow startup, 6 December 2026

- Scope: source correction for `FM-CREATOR-001`, isolated from transition and runtime execution.
- Evidence: [GitHub run 47432486457](https://github.com/FanMind/FanMind/actions/runs/47432486457) on `7965e9c26cd862f0f01dfe4d34f3d8908ca16c51` failed before creating any jobs. GitHub rejected the reusable deployment call because its source-seal job requires `actions: read`, `checks: read` and `pull-requests: read` beyond the caller's `contents: read`.
- Correction: grant those three read permissions on the existing reusable deploy call only. The existing Creator workflow test compares that job's token permissions with the called source-seal job.
- Target execution still requires the separate current authorization, exact release and target preflight. The prior Creator transition authorization remains consumed. This source correction did not dispatch any target operation.
