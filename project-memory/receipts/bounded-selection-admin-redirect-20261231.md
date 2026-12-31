# Bounded Page selection body and configured admin redirect origin

- Date: 2026-12-31
- Scope: two request-handling paths and their tests. No workflow, database, dependency or configuration change.
- `src/app/api/integrations/facebook/select/route.ts`: the form body is read through `readBoundedFormDataRequest` with a limit of 8000 bytes. A larger body is answered with 413; an unreadable body keeps the existing invalid-selection redirect.
- `src/lib/adminRedirects.ts`: admin redirects use the configured application URL, otherwise the origin of the request URL. Forwarded host headers are no longer used.
- `tests/public-redirect-origin.cases.mjs`: covers both behaviours with synthetic requests.
- State: source and tests only; nothing deployed, no provider or database was contacted.
- Rollback: revert the commit.
