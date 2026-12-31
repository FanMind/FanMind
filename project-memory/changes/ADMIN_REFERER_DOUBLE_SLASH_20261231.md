# Admin referer path: reject targets that start with two slashes

- Date: 2026-12-31
- Status: IMPLEMENTED (not deployed)
- Source: owner-directed follow-up.
- Risk: R2, redirect safety on platform-admin routes.
- Change: `getSafeAdminRefererPath` accepts only http(s) or relative referers and returns null unless the parsed path starts with exactly one `/`; unparsable values return null, so the caller uses its fixed fallback.
- Evidence: `tests/public-redirect-origin.cases.mjs`.
- Recovery: revert the commit.
