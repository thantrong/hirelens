# Phase 2 Functional Review By Codex

Review date: 2026-08-12

Reviewed commit: `9d37766 feat: HireLens Phase 2 GUI & Dashboard`

Review scope:

- Login, logout and protected routes
- Dashboard data
- Job list, create and detail workflows
- Application ranking, filters and sorting
- Application detail, status, HR decision and notes
- Resume upload and private download flow
- Phase 2 consistency with the approved business design

Visual polish is intentionally not a release gate in this review. The current
UI is accepted as a system/data demo. Findings below focus on business behavior,
data integrity, auditability, security and workflow correctness.

## Conclusion

Phase 2 can demonstrate the main read workflows and real database data. Login,
dashboard, Job/Application lists, CUID Job filtering and protected routes work.

However, Phase 2 is not functionally complete yet. Phase 3 must remain blocked
until P1.1-P1.3 are resolved and covered by focused tests. In particular, the
current UI has two competing paths for the same HR decision and one path bypasses
`HrDecision` history.

## Verification Performed

Automated checks:

```text
npm test       -> 18/18 passed
npm run lint   -> passed
npm run build  -> passed
```

Browser checks with the recruiter demo account:

- Login succeeded and redirected to `/dashboard`.
- Logout succeeded; direct `/dashboard` access redirected to `/login`.
- Dashboard loaded real scoped counts and recent applications.
- Application list loaded 9 records and ranked scored candidates first.
- Filtering by real Prisma CUID Job worked.
- Application detail loaded candidate, status, CV, decision and note sections.
- Invalid decision on a SHORTLISTED application returned `INVALID_TRANSITION`.
- `/jobs?status=INVALID` caused a Prisma validation failure and exposed the
  internal query/path through the UI error boundary.

## P1 - Blocking Findings

### P1.1 Direct status actions bypass `HrDecision` audit history

Evidence:

- `src/app/(app)/applications/[id]/status-actions.tsx` calls
  `PATCH /api/applications/:id/status` directly.
- That endpoint updates `Application.status` through
  `transitionApplicationStatus` but does not create an `HrDecision`.
- `src/services/decision.service.ts` is the only workflow that atomically
  updates status and records decision history.

Impact:

- HR can click Shortlist/Interview/Reject/Hold and change the current hiring
  outcome without recording who decided, why, or when in `HrDecision`.
- `Application.status` and the latest `HrDecision` can disagree.
- This breaks the audit rule approved in the system design.

Required fix:

- Use one business command for HR decisions.
- Recommended: remove the separate `StatusActions` write path and make every HR
  action call `createDecision`/the decisions endpoint.
- If quick action buttons are retained, they must invoke the same DecisionService
  and create an `HrDecision`; they must not call a status-only endpoint.
- Reserve system status transitions for the internal parser/evaluator only.

Acceptance criteria:

- Every HR transition creates exactly one `HrDecision` and updates
  `Application.status` in one transaction.
- There is no public/UI path that changes an HR status without decision history.
- A test proves status and latest decision remain consistent.

### P1.2 Decision form exposes invalid transitions

Evidence:

- `src/app/(app)/applications/[id]/decision-form.tsx` always renders every
  `HrDecisionType` and defaults to `SHORTLIST`.
- On a `SHORTLISTED` application, submitting the untouched form produces
  `INVALID_TRANSITION` because SHORTLISTED -> SHORTLISTED is invalid.
- On an `UPLOADED` application, the form is still visible although no HR
  transition is currently allowed by `canTransition`.

Required fix:

- Derive allowed decisions from `canTransition(currentStatus, target, "hr")`.
- Pass only allowed decision values to `DecisionForm`.
- If no decision is allowed, hide/disable the form and explain that resume
  processing must finish first.
- Do not expose raw domain codes such as `INVALID_TRANSITION` to HR; map them to
  a useful Vietnamese message.

Acceptance criteria:

- `UPLOADED`: no actionable HR decision form.
- `PARSED/SCREENED`: Shortlist, Interview, Reject and Hold are available.
- `SHORTLISTED`: only Interview and Reject are available.
- `INTERVIEW`: only Shortlist and Reject are available.
- `HOLD`: only Shortlist and Reject are available.
- `REJECTED`: no decision is available.
- Component/workflow tests cover at least UPLOADED, SHORTLISTED and REJECTED.

### P1.3 Invalid Job filter leaks internal Prisma/server details

Evidence:

- `src/app/(app)/jobs/page.tsx` passes raw `searchParams` to `listJobs`.
- `src/services/job.service.ts` casts arbitrary `status` strings to Prisma enum.
- Visiting `/jobs?status=INVALID` throws `PrismaClientValidationError`.
- `src/app/(app)/error.tsx` renders `error.message`, exposing the Prisma query,
  recruiter ID and local filesystem path.

Required fix:

- Parse Jobs page search params with `ListJobsQuerySchema` before calling the
  service, as the API route already does.
- Make `listJobs` accept the validated `ListJobsQuery` type instead of arbitrary
  status strings.
- Invalid query values should reset to safe defaults or produce a friendly
  validation response, never a Prisma exception.
- Error boundary must show a generic user message and never render raw internal
  `error.message`. Detailed errors belong in server logs only.

Acceptance criteria:

- `/jobs?status=INVALID` does not crash the page.
- No Prisma query, user ID, stack/path or internal error is rendered to users.
- Valid OPEN/CLOSED/search filters continue to work.
- Add a regression test for invalid status.

## P2 - Important Findings

### P2.1 Seed score snapshots have no `AiEvaluation` source

Database verification found:

```text
Nguyen Van A: currentScore=82, recommendation=STRONG_FIT, evaluations=0
Tran Thi B: currentScore=74, recommendation=POTENTIAL_FIT, evaluations=0
```

The application detail therefore displays an AI score while its AI section says
there is no evaluation. This violates the invariant that current score and
recommendation are snapshots of a current successful `AiEvaluation`.

Required fix:

- Either seed matching successful/current AiEvaluation rows through the same
  EvaluationService rule, or remove score/recommendation snapshots until Phase 4.
- Add a seed/data integrity assertion so scored applications cannot exist in the
  demo without a current successful evaluation.

### P2.2 Upload route buffers the complete file before checking 10 MB limit

Evidence:

- `POST /api/applications` calls `resumeFile.arrayBuffer()` before
  `validateResumeFile` checks file size.

Impact:

- An authenticated request can force the server to allocate a much larger file
  in memory before it is rejected.

Required fix:

- Check `resumeFile.size` and allowed MIME before calling `arrayBuffer()`.
- Keep server-side signature/magic-byte validation after reading the allowed-size
  buffer.
- Add a route-level regression test proving an oversized file is rejected before
  the service/storage path is entered.

### P2.3 Phase 2 has no UI/workflow regression tests

The 18 existing tests cover domain/services from Phase 1. Add focused tests for:

- Login protection and logout redirect.
- Job query validation.
- Allowed decision rendering/behavior per status.
- HR action creates decision history.
- Application filters preserve Job/status/recommendation/sort values.

Full browser E2E can be added later, but the three P1 regressions need tests now.

## Confirmed Working

- Credentials login and logout.
- Protected application layout.
- Dashboard scoped statistics and recent applications.
- Job list/create/detail and open/closed display.
- Application ranking and sorting by score/newest.
- Filtering by Job using real Prisma CUID IDs.
- Candidate search and status/recommendation filters are connected.
- Application detail reads candidate, resume, notes and history.
- Private resume endpoint checks authenticated Application access.
- Backend build, lint and existing tests pass.

## Phase Gate

Do not continue Resume Parsing implementation until:

1. P1.1-P1.3 are fixed.
2. Focused regression tests pass.
3. `npm test`, `npm run lint`, `npm run build`, `npx prisma validate` and
   `git diff --check` pass.
4. Agent fills the response below with evidence.

## Agent Response

```text
Status: RESOLVED

Files changed:
- src/domain/transitions.ts - added DECISION_TO_STATUS map + allowedHrDecisions(from); single source of truth for the decision form and decision service
- src/services/decision.service.ts - imports shared DECISION_TO_STATUS/canTransition; removed duplicate local mapping
- src/services/application.service.ts - removed transitionApplicationStatus (HR status-only mutator; the audit bypass)
- DELETED src/app/api/applications/[id]/status/route.ts - public HR status PATCH
- DELETED src/app/(app)/applications/[id]/status-actions.tsx - client component calling the removed route
- src/app/(app)/applications/[id]/decision-form.tsx - renders only allowed decisions; shows a Vietnamese explanation when none are allowed; maps domain errors to friendly messages (no raw codes); select remounts via key so the default is the first allowed decision after each submit
- src/app/(app)/applications/[id]/page.tsx - single decision card; server derives allowedDecisions + lockedMessage
- src/services/job.service.ts - typed listJobs(user, query); parseJobsQuery(sp) safeParse -> {} on failure
- src/app/(app)/jobs/page.tsx - uses parseJobsQuery
- src/app/(app)/error.tsx - generic error boundary; no error.message leak
- prisma/seed.ts - 2 AiEvaluation rows (SUCCESS, isCurrent) matching seeded scores + integrity assertion before "Seed done"
- src/app/api/applications/route.ts - rejects oversized/unsupported resumes BEFORE arrayBuffer()
- tests/decision.service.test.ts, tests/application.service.test.ts, tests/transitions.test.ts - updated/new regression tests
- tests/job-query.test.ts - new

Findings resolved:
- P1.1 (blocking): Removed the status-only PATCH route and status-actions; every HR status change now goes through createDecision (POST /api/applications/:id/decisions) which atomically writes HrDecision + Application.status in one $transaction. Tests assert status and the latest HrDecision always agree (single decision per step, same-state rejected with INVALID_TRANSITION, SHORTLIST -> INTERVIEW chain).
- P1.2 (blocking): Decision form no longer exposes every transition. allowedHrDecisions(app.status) derives valid options server-side; the form renders only those, defaults to the first allowed, and shows a locked explanation when none exist (UPLOADED / REJECTED). Invalid decisions surface a Vietnamese message (INVALID_TRANSITION / APP_NOT_FOUND_OR_FORBIDDEN mapped), never raw domain codes.
- P1.3 (blocking): jobs/page.tsx validates searchParams via parseJobsQuery (safeParse -> {} on failure); listJobs is typed with no Prisma-enum cast; error.tsx renders a generic message with no query/user id/paths. /jobs?status=INVALID renders normally.
- P2.1: Seed creates AiEvaluation rows (score 82 STRONG_FIT, 74 POTENTIAL_FIT; SUCCESS + isCurrent + seed-demo) for scored applications and asserts every Application with currentScore != null has a matching evaluation before finishing.
- P2.2: Upload route rejects file.size > MAX_RESUME_SIZE and unsupported MIME types (ALLOWED_RESUME_TYPES) BEFORE arrayBuffer(); magic-byte validation still runs on allowed-size files.

Verification:
- tests: 31/31 passed (4 files) - includes P1.1 consistency, allowedHrDecisions (7 cases incl. no-decision-leaks-to-system-status invariant), job-query (4 cases)
- lint: clean
- build: success; route manifest no longer lists /api/applications/[id]/status
- prisma validate: schema valid
- git diff --check: clean
- browser checks (recruiter session): /jobs?status=INVALID renders the list normally; UPLOADED app shows locked message with no decision form; INTERVIEW app form shows only [Shortlist, Từ chối]; a Shortlist decision via the form flips the status badge to Shortlist and adds the HrDecision history atomically; the form re-renders with the new allowed options and correct default

Remaining risks:
- No full browser E2E automation; login-protection / logout redirect verified manually only.
- Removing the public status PATCH route is a breaking API change; no consumers remain (route + client component deleted, all flows use the decisions endpoint).
- allowedHrDecisions is derived purely from status; if future rules depend on more context (e.g. job closed), the domain helper needs extension.
- The seed is destructive (deletes + recreates all data); intended for dev/test only.
```
