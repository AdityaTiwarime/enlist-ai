# Roadmap

| Phase | Scope | Status |
|---|---|---|
| **1. Foundation** | Repository, architecture, authentication, organizations, roles, recruiter dashboard, jobs, candidates, resumes, skills, pipeline, audit log | **Done** |
| 2. Interview infrastructure | Interviews, scheduling, invitation links, candidate join, consent | Next |
| 3. Coding assessments | Monaco editor, question bank, sandboxed execution, test cases, live sync | Planned |
| 4. Live video | LiveKit rooms, interview workspace, reconnection | Planned |
| 5. Dual camera | QR pairing, phone camera page, both feeds, camera health | Planned |
| 6. Integrity engine | Browser and code signals, timeline, desktop agent, explainable alerts | Planned |
| 7. AI evaluation | Draft evaluations, summaries, question generation, reports (always approved by a person) | Planned |
| 8. Enterprise | Rounds, scorecards, comparison, analytics, notifications, billing | Planned |
| 9. Production readiness | Security review, CSP, performance, deployment, monitoring | Planned |

## Phase 1 acceptance

> Recruiters can log in, create an organization, manage candidates, and create job positions.

Shown by the Playwright suite (`frontend/e2e/phase1.spec.ts`): register a workspace → sign in → create a job → add a candidate to it → upload a resume → confirm a suggested skill → move the candidate with a reason → add a note → filter by skill → see the pipeline → add a recruiter → see it in the audit log → sign in as that recruiter (no admin pages) → sign out.

## Known limits of Phase 1

- No email yet: new members get a temporary password from their admin; there is no password reset or email verification.
- No MFA or SSO.
- Resume skill suggestions use a fixed vocabulary and regular expressions, not a model. They are saved as unconfirmed until someone confirms them.
- Hiring stages are the six defaults; they can't be renamed or reordered yet.
- The pipeline board supports dragging with a mouse; keyboard users move candidates from the candidate page.
- Resumes are stored on local disk (a Docker volume). Object storage comes with production readiness.
- Docker images were written but not built in the development environment (Docker Hub wasn't reachable there); CI builds and runs everything else.
