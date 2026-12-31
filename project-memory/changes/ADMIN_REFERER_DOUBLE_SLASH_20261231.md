# Admin referer path: reject targets that start with two slashes

- Date: 2026-12-31
- Status: IMPLEMENTED (not deployed)
- Source: owner-directed follow-up.
- Risk: R2, redirect safety on platform-admin routes.
- Change: `getSafeAdminRefererPath` returns null when the parsed path starts with `//` (also via backslash or dot segments), so the caller uses its fixed fallback.
- Evidence: `tests/public-redirect-origin.cases.mjs`.
- Recovery: revert the commit.
