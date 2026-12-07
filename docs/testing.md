# Testing

## Backend (pytest, 23 tests)

Run against real PostgreSQL and Redis, not mocks (`ENLIST_TEST_DATABASE_URL`, `ENLIST_TEST_REDIS_URL`). Tables are truncated between tests.

| File | Covers |
|---|---|
| `test_auth.py` (9) | Registration creates the organization, its admin and the default stages; weak passwords refused; duplicate emails; wrong password and unknown email get the same answer; refresh rotation, and reusing an old refresh token ends the session; logout; missing or bad tokens; failed logins rate limited per account; health checks and security headers |
| `test_organizations.py` (4) | Admins add members and change roles; deactivating a member signs them out; the last admin can't be removed; one organization can't see another's data |
| `test_jobs.py` (2) | Recruiters create, everyone reads; skill lists trimmed and de-duplicated; experience range validated; search and status filters; archive (then 404) |
| `test_candidates.py` (7) | Lifecycle and permissions (interviewers get 403 on changes); duplicate email per organization (409); stage moves recorded in history; filters, search, sort, pagination; PDF and DOCX uploads with text extraction and unconfirmed skill suggestions; skill editing and confirming; refused uploads (a renamed executable, an empty file, over 5 MB, a broken PDF) and a path-traversal file name stored safely; notes, dashboard and audit entries |
| `test_migrations.py` (1) | Downgrade to base, upgrade to head, and `alembic check` finds no difference from the models |

## Frontend

`npm run lint`, `npm run typecheck` and `npm run build` must pass with no warnings.

## End-to-end (Playwright)

`frontend/e2e/phase1.spec.ts` runs the Phase 1 acceptance flow (see [`roadmap.md`](roadmap.md)) in Chromium against a running API and web app, with a small made-up resume in `e2e/fixtures/`. In CI it runs after the backend and frontend jobs pass.

Last local run (7 Dec 2026): 3 of 3 passed.

Bugs it found and that were fixed: the candidate form could submit "not linked to a job" when opened from a job, because the job list hadn't loaded yet; signing out sent people to `/login?next=…`; forms could fall back to a GET submit (putting the password in the URL) if the page's JavaScript failed to load, so every form now uses `method="post"`.
