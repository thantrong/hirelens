# HireLens — backend map and stabilisation workflow

Scope: source snapshot `a20b2b91`; first incremental stabilisation, not an architecture rewrite.

## Code map (current source)

HireLens uses one Next.js App Router application and Prisma/PostgreSQL. There are 31 API route files and 18 service modules. Organise work by capability, not by rewriting all routes at once.

| Capability | Entry points / use cases | Domain & infrastructure |
|---|---|---|
| Jobs and JD import | `api/jobs`, `job.service`, `jd-import.service` | `jd-import`, `enums` |
| Applications / candidates / CV | `api/applications`, `application.service`, `candidate*.service`, `resume.service`, `parse.service` | `resume-parsing`, `resume-layout`, `storage/`, `parsing/` |
| AI evaluation | `api/applications/[id]/evaluate`, `evaluation.service`, `ai-input.service`, `ai-evidence` | `ai-evaluation`, `ai/` |
| Hiring workflow | decisions, notes, interview routes; `decision.service`, `interview.service` | `transitions`, `enums` |
| Inbound / outbound mail | `api/inbound`, `api/emails`, confirm/preview routes; `inbound-email.service`, `outbound-email.service`, `email-settings.service` | `inbound-email`, `outbound-email`, `inbox/`, `outbound/`, `queue/` |
| Background work | admin queue drain; queue entry points used by services | `domain/jobs.ts`, `infrastructure/queue/` |
| Reporting/settings | dashboard, reports, settings routes; `dashboard.service`, `report.service`, `system-settings.service` | `operational-dashboard`, `lib/prisma.ts`, `lib/secrets.ts` |

Cross-cutting: `lib/session.ts` / auth, Zod validation, `lib/api.ts` responses, Prisma schema and migrations. Recruiter ownership and ADMIN permissions are invariants, as are HR-controlled decisions and state transitions. Existing detailed design documents describe original phase boundaries; use source and tests for current behaviour.

## First slice: queue and test boundary

```text
service -> job-queue.ts -> job.repository.ts (enqueue / idempotency)
                                  | re-export lifecycle
                                  v
job-runner.ts -> job-lifecycle.ts (claim / complete / retry / fail / recover)
      |
      +-> handlers.ts -> internal services
```

A status-only settlement predicate matched a newer RUNNING lease. After recovery and reclaim, an older worker could wrongly complete, retry or fail the same job. The previous stale-recovery scan had the same race. Four mock tests reproduced the issue. Each claim now includes a unique opaque lease in lockedBy and settlements/recovery compare the observed lease, time and attempt atomically. The repository still exports the same lifecycle operations; the internal callers now supply their claim. No API or schema migration.

This is state fencing, **not exactly-once execution**. A worker already executing an external side effect may still finish after expiry. Do not enable an automatic retry of uncertain email sends based on this change alone. Treat mixed old/new worker deployments as unsafe during the transition; stop/drain old runners before releasing the change.

## How another agent should work on HireLens

1. Read AGENTS.md and the relevant capability files/tests. Start `pah.py start` with observable acceptance criteria.
2. Reproduce one failure with synthetic data; capture expected vs observed. If blocked, note the dependency rather than loosening checks.
3. Change the smallest responsible layer. Preserve contracts and keep a test that fails on the original bug.
4. Start local PostgreSQL only for integration tests; independently run unit tests, lint and route-generated typecheck. Review `.harness/checks.json` and invoked scripts. The owner reviews and approves the fingerprint before `pah.py verify`. A changed plan requires new approval. Build is a separate release check (may require Google font network access).
5. Review diff, trace success/failure/boundary paths, and report checks, limitations and next task. No automatic merge/deploy.

```bash
npm ci
npx prisma generate
npm run test:unit
docker compose up -d
npm run test:integration
npm run typecheck
npm run lint
# With an installed helper:
python3 ~/.local/share/personal-ai-harness/pah.py plan
# Owner only: approve the reviewed SHA256 output.
python3 ~/.local/share/personal-ai-harness/pah.py verify
```

The integration harness creates a unique local database per run using a validated `TEST_DATABASE_URL` namespace, injects the exact URL into test workers, sanitises provider credentials and removes only its own database and temporary storage. New specs default to integration; move truly DB-independent specs to the unit allowlist after review. If a run is killed before teardown, an orphaned randomly named test DB may need manual cleanup.

## Pilot evidence (22 Dec 2026)

| Check | Result |
|---|---|
| Original `npm test` without DB | Blocked during global setup (before test execution) |
| First lease tests against original repository | 4 failing assertions, 137 passing |
| Same lease tests after fencing | All 141 tests passed before the additional isolation tests |
| Full suite, isolated PostgreSQL 16.16 | 36 files, 304/304 tests passed, including real DB lease regression |
| Prisma generate, lint, route type generation and TypeScript | Passed |
| Next.js production build | Passed with isolated placeholder settings (no deployment) |

No external Gmail or AI operations with real accounts, production database, UI
end-to-end test or deployment were performed. Current test outcomes establish
regression coverage, not complete backend correctness. This plan is prepared
for owner review; it has not been approved on the owner's behalf.

## Incremental backlog (investigate before implementing)

| Priority | Next slice | Proof before merge |
|---|---|---|
| P1 | Queue execution safety: manual FAILED re-enqueue races, job side effects and lease expiry/heartbeat | Parallel claim/retry test; test provider with no duplicate sends; state invariants |
| P1 | Email inbound/outbound service boundaries, transaction ownership and failure recovery | Synthetic email fixtures and fake provider; confirmed snapshot and retry tests |
| P1 | Access-control audit of all 31 API routes including admin/cron | Unauthenticated, recruiter-owner/non-owner and admin cases; no real mail |
| P2 | Split orchestration from pure parsing/evaluation policies where tests show coupling | Existing parsing/evaluation tests, contract-preserving golden fixtures; no live AI |
| P2 | Settings/provider configuration and cache invalidation | Test missing config, key rotation with fake keys, concurrency and no secret logging |

Avoid a full rewrite, new database, new framework or new service split without a measured reason.
