# Enlist AI

A hiring workspace built to carry fair, verifiable technical interviews.

**Phase 1 (this release):** recruiters create an organization, invite their team, publish job positions, add candidates with resumes, confirm skills, and move people through a shared pipeline. Every change is audited.

Live interviews, coding assessments, dual-camera proctoring and the integrity engine are designed in [`docs/architecture.md`](docs/architecture.md) and scheduled in [`docs/roadmap.md`](docs/roadmap.md). None of that is built yet.

## Stack

| Layer | Technology |
|---|---|
| API | Python 3.13, FastAPI, SQLAlchemy 2 (async), Alembic, PostgreSQL 16, Redis 7 |
| Auth | Argon2id passwords, 15-minute JWT access token held in memory, rotating httpOnly refresh cookie with reuse detection |
| Web | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query, Zustand, React Hook Form + Zod |
| Tests | pytest against real Postgres and Redis, Playwright end-to-end |
| Delivery | Docker Compose, GitHub Actions |

## Run it

### With Docker

```bash
cp .env.example .env
docker compose up --build
```

Open http://localhost:3000 and click **Create workspace**. The API is at http://localhost:8000 (OpenAPI docs at `/docs` outside production).

### Without Docker

You need PostgreSQL 16 and Redis 7 running locally, with a database `enlist` owned by user `enlist` (password `enlist`).

```bash
# API
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.asgi:app --reload --port 8000

# Web (second terminal)
cd frontend
npm install
npm run dev
```

The web app forwards `/api/v1/*` to the API on the same origin, so the refresh cookie stays first-party. Set `API_URL` if the API is not on `http://localhost:8000` (it is read at build time).

## Roles

| Role | Can |
|---|---|
| Admin | Everything, plus team members, workspace settings and the audit log |
| Recruiter | Create and edit jobs and candidates, upload resumes, confirm skills, move stages |
| Interviewer | View jobs and candidates, add notes |

The person who creates the workspace is its admin. The API checks roles on every request; the UI only hides what you can't use.

## Tests

```bash
cd backend && pytest                       # 23 tests, needs Postgres + Redis (database enlist_test)
cd frontend && npm run lint && npm run typecheck && npm run build
cd frontend && npm run test:e2e            # needs the API on :8000 and the web app on :3000
```

See [`docs/testing.md`](docs/testing.md) for what each suite covers.

## Repository

```
backend/     FastAPI app (app/modules/<feature>), Alembic migrations, tests
frontend/    Next.js app (src/app routes, src/components, src/lib), Playwright tests in e2e/
docs/        architecture, roadmap, testing
.github/     CI: backend lint + tests + audit, frontend lint + types + build + audit, e2e
```

## Configuration

All API settings are environment variables prefixed `ENLIST_` (see [`.env.example`](.env.example)). In `staging` and `production` the API refuses to start with the development JWT secret, without `ENLIST_COOKIE_SECURE=true`, or with the default database password.
