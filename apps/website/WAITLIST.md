# Waitlist deployment

Restored from the November waitlist implementation. The website now bundles the waitlist handler into the existing Cloudflare Pages advanced-mode worker, so no root Pages Functions directory is required.

- Keep the existing D1 database and bind it to the Pages project as `WAITLIST_DB` in each environment that should accept signups.
- If the database does not already contain the table, apply `migrations/0001_waitlist.sql` to that D1 database. The migration is idempotent and does not remove existing entries. Do not create a replacement database if the existing waitlist database is still available.
- Build the website normally; `public/_routes.json` includes `/api/waitlist` so the bundled worker receives the POST request.
- Run `node --test apps/website/test/waitlist.test.mjs` from the repository root. For a deployment smoke test, use a Pages preview bound to a test D1 database, not the live list.
