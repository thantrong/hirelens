# Agent task: Phase 5.2 durable processing queue

Read `.docs/PHASE_5_IMPLEMENTATION_PLAN.md` and all current code before editing.
Phase 5.1 was just implemented in this dirty working tree. Preserve all existing
and uncommitted work. Do not commit, revert, reset, or delete unrelated changes.

Implement only the durable background processing foundation:

1. Add Prisma enums/models for a database-backed job queue supporting job types
   `PARSE_RESUME`, `EVALUATE_APPLICATION`, `PROCESS_INBOUND_EMAIL`, and
   `SEND_OUTBOUND_EMAIL`, even if only the first two have handlers now.
2. Persist payload, status, attempts, maxAttempts, nextRunAt, lockedAt,
   lockedBy, completedAt, lastError, and a unique idempotency key. Add indexes
   needed to claim runnable jobs efficiently.
3. Create a repository/runner abstraction that atomically claims jobs, limits a
   drain batch/concurrency, retries transient failures with capped exponential
   backoff, and marks permanent failures. Recover stale locks safely.
4. Replace the current misleading inline `enqueue*` implementation. Enqueue must
   first create/reuse a durable row. Parse success must enqueue evaluation.
5. Upload should return promptly with queued state rather than await parse + AI.
   It may schedule a best-effort local drain only after the durable row exists;
   process termination must leave recoverable pending work.
6. Add an authenticated/admin or secret-protected drain endpoint suitable for a
   local demo/cron. Do not expose an unauthenticated worker endpoint.
7. Manual parse/evaluate routes must retain their current user-facing behavior
   where appropriate and must not allow reprocessing finalized HR decisions.
8. Add focused tests for idempotency, claiming, retry/backoff, stale locks,
   parse-to-evaluation chaining, authorization, and prompt upload response.
9. Add a safe migration without resetting data. Update docs/env examples only
   when needed.

Do not implement Gmail/inbound parsing UI or outbound candidate email here.
Do not add a duplicate Application pipeline status. Do not expose secrets.

Run Prisma generate/validate, full tests, TypeScript, lint, build, and diff check.
At the end summarize changes, validation, and remaining risks.
