# Enlist AI architecture

The technical design for the whole product (Part 25 of the product specification). Phase 1 is built; everything else is the plan, marked in [`roadmap.md`](roadmap.md).

## 1. Technical architecture

A **modular monolith**: one FastAPI application with strict module boundaries (each module owns its tables, schemas, service and router), plus two components that must run separately for security reasons:

| Component | Why separate | Phase |
|---|---|---|
| API (FastAPI) | Everything except untrusted code and real-time media | 1 |
| Web app (Next.js) | Recruiter, interviewer and candidate interfaces; mobile camera page | 1 |
| PostgreSQL | System of record, one schema, every row scoped by `organization_id` | 1 |
| Redis | Rate limits, short-lived tokens (pairing, invitations), WebSocket fan-out (pub/sub) | 1 |
| Object storage (local disk → S3) | Resumes, consented recordings | 1 (local) |
| Code runner (Judge0 or own sandbox) | Candidate code is untrusted: never runs in the API process | 3 |
| LiveKit server | WebRTC media routing (SFU); the API only issues room tokens | 4 |
| Desktop agent (Tauri/Rust) | Optional, runs on the candidate's computer with consent | 6 |

```mermaid
flowchart LR
    subgraph Clients
      R[Recruiter / Interviewer<br/>Next.js]
      C[Candidate laptop<br/>browser]
      P[Candidate phone<br/>mobile browser]
      A[Desktop agent<br/>Tauri, optional]
    end
    R & C & P -->|HTTPS REST| API[FastAPI modular monolith]
    R & C -->|WSS| API
    A -->|signed events| API
    R & C & P <-->|WebRTC media| LK[LiveKit SFU]
    API -->|room tokens| LK
    API --> PG[(PostgreSQL)]
    API --> RD[(Redis)]
    API --> S3[(Object storage)]
    API -->|submissions| J[Code runner<br/>isolated containers]
```

## 2. Request and data flow (Phase 1)

```mermaid
sequenceDiagram
    participant B as Browser (Next.js)
    participant A as API
    participant D as PostgreSQL
    B->>A: POST /auth/login
    A->>D: verify Argon2id hash, write audit row
    A-->>B: access token (15 min, memory) + refresh cookie (httpOnly)
    B->>A: GET /candidates (Bearer token)
    A->>D: SELECT ... WHERE organization_id = :caller_org
    A-->>B: candidates of the caller's organization only
```

## 3. Repository structure

```
enlist-ai/
├── backend/
│   ├── app/
│   │   ├── core/          config, logging, middleware, rate limiting, security headers
│   │   ├── db/            base, mixins, session
│   │   ├── modules/
│   │   │   ├── auth/            register, login, refresh rotation, roles   (Phase 1)
│   │   │   ├── organizations/   organization settings, members            (Phase 1)
│   │   │   ├── jobs/            job positions                              (Phase 1)
│   │   │   ├── candidates/      candidates, resumes, skills, pipeline     (Phase 1)
│   │   │   ├── audit/           append-only audit log                     (Phase 1)
│   │   │   ├── interviews/ invitations/ assessments/ coding/ video/
│   │   │   ├── camera/ integrity/ desktop_agent/ evaluation/
│   │   │   └── reports/ analytics/ notifications/ billing/           (later phases)
│   │   └── main.py
│   ├── alembic/           migrations
│   └── tests/             pytest against real PostgreSQL and Redis
├── frontend/              Next.js (App Router), TypeScript, Tailwind, shadcn-style UI
├── desktop-agent/         Tauri + Rust (Phase 6)
├── docs/                  architecture, roadmap, security, testing
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## 4. Database ER diagram

Phase 1 tables are solid; the rest is the planned schema.

```mermaid
erDiagram
    organizations ||--o{ users : "has members"
    organizations ||--o{ jobs : owns
    organizations ||--o{ candidates : owns
    organizations ||--o{ hiring_stages : defines
    organizations ||--o{ audit_logs : records
    users ||--o{ refresh_tokens : sessions
    jobs ||--o{ candidates : "applied to"
    hiring_stages ||--o{ candidates : "current stage"
    candidates ||--o{ candidate_resumes : uploads
    candidates ||--o{ candidate_skills : has
    candidates ||--o{ candidate_stage_history : moves
    candidates ||--o{ candidate_notes : notes

    candidates ||--o{ interviews : "is interviewed"
    interviews ||--o{ interview_invitations : "sent as"
    interviews ||--o{ interview_participants : includes
    interviews ||--o{ interview_sessions : "runs as"
    interviews }o--o| assessments : uses
    assessments ||--o{ assessment_questions : contains
    interview_sessions ||--o{ coding_submissions : produces
    interview_sessions ||--o{ code_revision_events : records
    interview_sessions ||--o{ secondary_camera_sessions : pairs
    interview_sessions ||--o{ browser_activity_events : emits
    interview_sessions ||--o{ desktop_agent_sessions : "may have"
    interview_sessions ||--o{ integrity_events : yields
    interview_sessions ||--o{ consent_records : requires
    interviews ||--o{ interview_evaluations : "evaluated by"
```

## 5. Database schema

Rules for every table: UUID primary keys (random, not guessable), `created_at`/`updated_at`, `organization_id` on every tenant row with an index, foreign keys with explicit `ON DELETE`, Alembic migrations only, soft delete (`archived_at`) where history matters, secrets and tokens stored as hashes or encrypted.

**Phase 1 (built):**

| Table | Key columns |
|---|---|
| `organizations` | name, slug (unique), is_active |
| `users` | organization_id, email (unique), full_name, password_hash (Argon2id), role (`org_admin`, `recruiter`, `interviewer`), is_active, last_login_at |
| `refresh_tokens` | user_id, family_id, token_hash (SHA-256), expires_at, revoked_at |
| `jobs` | organization_id, title, description, required_skills[], preferred_skills[], min/max experience years, location, employment_type, status (`draft`, `open`, `closed`), created_by, archived_at |
| `hiring_stages` | organization_id, name, position, is_terminal (default: Applied → Screening → Assessment → Technical Interview → Managerial Interview → Final Decision) |
| `candidates` | organization_id, job_id, stage_id, full_name, email (unique per organization), phone, location, years_experience, source, status (`active`, `hired`, `rejected`, `withdrawn`), created_by, archived_at |
| `candidate_resumes` | organization_id, candidate_id, file name, content type, size, sha256, storage_key, extracted_text, parse_status |
| `candidate_skills` | organization_id, candidate_id, name, source (`resume_extracted` or `manual`), verified (false until a person confirms) |
| `candidate_stage_history` | organization_id, candidate_id, from_stage_id, to_stage_id, moved_by, note |
| `candidate_notes` | organization_id, candidate_id, author_id, body |
| `audit_logs` | organization_id, actor_id, action, target_type, target_id, ip, request_id, details JSONB |

**Planned (by phase):** `interviews`, `interview_invitations` (token hash, expires_at, max_entries), `interview_participants`, `interview_sessions`, `consent_records` (2); `assessments`, `assessment_questions`, `question_categories`, `test_cases`, `coding_submissions`, `code_execution_results`, `code_revision_events` (3); `interview_recordings` (4); `secondary_camera_sessions`, `device_pairing_tokens`, `camera_connection_events`, `camera_health_events`, `camera_consent_records` (5); `browser_activity_events`, `desktop_agent_sessions`, `application_signatures`, `application_detection_events`, `integrity_events`, `integrity_scores`, `integrity_reviews` (6); `interview_evaluations`, `interviewer_scorecards` (7); `notifications`, `subscriptions`, `system_design_sessions` (8).

## 6. API specification

REST under `/api/v1`, JSON, OpenAPI docs at `/docs` (off in production). Errors are `{"detail": ...}` with a request ID header. Every endpoint requires a valid access token unless marked public, and every query is scoped to the caller's organization (another tenant's ID returns 404).

**Phase 1 (built):**

| Method | Path | Who |
|---|---|---|
| POST | `/auth/register` (creates organization + admin), `/auth/login`, `/auth/refresh`, `/auth/logout` | public |
| GET | `/auth/me` | signed in |
| GET, PATCH | `/organizations/current` | read: all; update: org admin |
| GET, POST, PATCH | `/organizations/members`, `/organizations/members/{id}` | read: all; change: org admin |
| GET, POST | `/jobs` | read: all; create: admin, recruiter |
| GET, PATCH, DELETE | `/jobs/{id}` (delete = archive) | read: all; change: admin, recruiter |
| GET | `/hiring-stages` | all |
| GET, POST | `/candidates` (filters: job, stage, status, search; sorting; pagination) | read: all; create: admin, recruiter |
| GET, PATCH, DELETE | `/candidates/{id}` | read: all; change: admin, recruiter |
| POST | `/candidates/{id}/resume` (upload + text extraction + suggested skills) | admin, recruiter |
| GET | `/candidates/{id}/resume` (download) | all |
| PUT | `/candidates/{id}/skills` (edit, verify) | admin, recruiter |
| POST | `/candidates/{id}/stage` (move; recorded in history) | admin, recruiter |
| POST | `/candidates/{id}/notes` (notes come back with the candidate) | all |
| GET | `/dashboard/summary` | all |
| GET | `/audit-logs` | org admin |

**Planned:** the endpoints in Part 18 of the specification (interviews, invitations, assessments, code, integrity, agent, camera, evaluation, reports), with the same rules.

## 7. WebSocket architecture (Phase 2+)

- One endpoint, `wss://…/api/v1/ws/interviews/{id}`, authenticated with a **short-lived WebSocket ticket** (one-time, 30 s, in Redis) obtained over REST, because browsers can't send an Authorization header on WebSocket upgrade and tokens in URLs end up in logs.
- Channels inside a connection: `code` (live editor ops), `integrity` (alerts), `camera` (device status), `session` (presence). The server checks the participant's role for each channel (a candidate never receives integrity alerts).
- Fan-out across API replicas through **Redis pub/sub**; durable facts (code revisions, events) are written to PostgreSQL first, then published.
- Heartbeats every 15 s; reconnect with the last seen sequence number to replay missed events from the database.

## 8. LiveKit architecture (Phase 4)

- LiveKit server (self-hosted or LiveKit Cloud) routes media; the API never touches audio/video.
- The API issues **room tokens** per participant with explicit grants: interviewer (publish + subscribe), candidate laptop (publish camera/mic, subscribe), candidate phone (publish camera only, no subscribe, no data).
- Room name = interview session ID. Participant identity = `role:session-participant-id`, so feeds are attributable.
- Recording (Egress) only when the organization enables it **and** the candidate gives separate recording consent.

## 9. Dual-camera architecture (Phase 5)

```mermaid
sequenceDiagram
    participant L as Candidate laptop
    participant A as API
    participant P as Phone browser
    participant K as LiveKit
    participant I as Interviewer
    L->>A: request pairing (authenticated candidate session)
    A-->>L: QR = https://…/pair?t=<one-time token> (2 min, hash stored)
    P->>A: POST /camera/pair {token}
    A->>A: consume token once, bind to session, create phone participant
    A-->>P: camera consent screen → LiveKit token (publish camera only)
    P->>K: publish camera track
    K-->>I: second video track
    A-->>I: WS camera.connected
```

Health: the phone sends heartbeats; LiveKit track events and missed heartbeats become `camera_connection_events`. A disconnect notifies both sides and is recorded, never treated as misconduct.

## 10. Integrity engine architecture (Phase 6)

```mermaid
flowchart LR
    BE[Browser events<br/>focus, visibility, paste size] --> IN[Ingest + validate<br/>per-session sequence]
    CE[Code revision events] --> IN
    AG[Desktop agent<br/>signed app-presence events] --> IN
    CAM[Camera events] --> IN
    IN --> EV[(integrity_events)]
    EV --> RU[Rules engine<br/>configurable, explainable]
    RU --> SC[Integrity summary<br/>risk + evidence confidence + coverage]
    SC --> AL[Live alerts over WS]
    SC --> RV[Human review]
```

- Evidence and conclusions are separate: each alert lists the events behind it, how they were detected, confidence, and **monitoring coverage** (a browser-only session says so and never claims app inspection).
- Signal classes are distinct: confirmed application signature, possible match, behavioural anomaly, no signal, monitoring unavailable.
- Statuses: no significant signals / low concern / needs review / high-priority review. **No automatic rejection.**
- No clipboard contents, no browsing history, no keystrokes, no hidden capture.

## 11. Desktop agent architecture (Phase 6)

- Tauri + Rust, Windows first. Installed by the candidate, shows what it checks, asks for consent, shows a visible "monitoring active" indicator, and stops when the interview ends.
- Checks only process and window metadata against a **signed application catalog** (name, publisher, executable signature), never memory, keystrokes or screen content.
- Pairs with an interview session through a one-time code; events are signed with a per-session key and sent with sequence numbers; missing heartbeats are reported as "monitoring interrupted", not as misconduct.
- Updates are signed; the agent reports its own version and integrity hash.

## 12. Security architecture

| Area | Control |
|---|---|
| Authentication | Argon2id; 15-minute JWT access token kept in memory; refresh token in an httpOnly, SameSite=Strict cookie, rotated on every use with reuse detection |
| Authorization | Roles checked server-side on every request (user re-read from the database, so deactivation is immediate) |
| Tenant isolation | `organization_id` from the caller's user on every query; foreign IDs return 404 |
| Abuse | Redis rate limits on login, registration and uploads |
| Uploads | Type allowlist by content (magic bytes), 5 MB limit, stored outside the web root with random keys, never executed |
| Data | Candidate personal data scoped by tenant, audit log of every change |
| Transport/headers | HTTPS in production; `no-store` and `nosniff` on API responses; the web app sends `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy. A nonce-based Content Security Policy is planned for Phase 9 |
| Later phases | Hashed one-time invitation and pairing tokens, WS tickets, sandboxed code execution with no network, signed agent, separate consents, retention and deletion |

## 13. Development milestone plan

| Phase | Scope | Acceptance |
|---|---|---|
| **1. Foundation** ✅ | Repository, architecture, auth, organizations, roles, recruiter dashboard, jobs, candidates, resumes, pipeline | Recruiters log in, create an organization, manage candidates and jobs |
| 2. Interview infrastructure | Interviews, scheduling, invitation links, candidate join, consent | A candidate joins securely by link |
| 3. Coding assessments | Monaco, question bank, builder, sandboxed execution, tests, live sync | Interviewer sees code changes live |
| 4. Live video | LiveKit, workspaces, reconnection | Interviewer and candidate talk on video |
| 5. Dual camera | QR pairing, phone camera page, both feeds, health | Phone feed beside the laptop feed |
| 6. Integrity engine | Browser + code signals, timeline, desktop agent, catalog, alerts | Genuine events, explainable alerts |
| 7. AI evaluation | Drafts, summaries, question generation, reports | Interviewer approves AI drafts |
| 8. Enterprise | Rounds, scorecards, comparison, analytics, notifications, billing | Full hiring workflow |
| 9. Production readiness | Security review, performance, deployment, monitoring | All features tested and deployable |
