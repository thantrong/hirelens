# Agent task: Phase 5.5 HR-confirmed recruitment email

Work in `/Users/thantrong/Code_TH/project`. The working tree is intentionally
dirty and contains completed Phase 1 through Phase 5.3 work. Preserve every
existing change. Do not commit, reset, revert, delete data, or edit secrets.

Read first:

- `.docs/PHASE_5_IMPLEMENTATION_PLAN.md`
- `.docs/SYSTEM_DESIGN.md`
- `prisma/schema.prisma`
- `src/infrastructure/queue/*`
- application detail UI and HR decision services/tests

## Goal

Implement Phase 5.5: HR can preview a deterministic interview invitation or
rejection/thank-you email, explicitly confirm it, and delivery then runs through
the existing durable queue. AI must never send or draft candidate email.

## Non-negotiable behavior

- Never enqueue or send because AI recommends a result or because an
  Application reaches `SCREENED`.
- Only an authenticated HR action from the application detail page may confirm
  an email.
- Interview invitation is allowed only when Application status is `INTERVIEW`.
- Rejection email is allowed only when Application status is `REJECTED`.
- Require a valid candidate email and an explicit confirmation request.
- Preview does not persist a send attempt and cannot send.
- Confirmation snapshots recipient, sender, subject, body, template type/version,
  application, confirmer, and confirmation time before enqueueing.
- Make confirmation idempotent. Repeated clicks/requests must not create duplicate
  queued sends. A deliberate resend must be a separate explicit action and may be
  deferred if it complicates the MVP.
- Provider delivery is behind an interface. Tests use a fake provider and never
  call a real network service.
- Use the Gmail API OAuth configuration already introduced for inbound where
  practical; add only server-side env documentation needed for send scope/from
  address. Never store OAuth credentials in the database or expose provider
  errors/secrets to the browser.
- Durable `SEND_OUTBOUND_EMAIL` handler must be added to the runner only after it
  exists. Retry transient rate-limit/5xx/network errors; permanently fail invalid
  recipient/auth/business-state errors.
- Record provider message ID, attempts, sent/failed timestamps, and short safe
  error. Preserve a complete audit trail.
- Keep UI Vietnamese, operational, accessible, and consistent with current design.
  Text must be at least 12px. Do not redesign unrelated screens or nest cards.

## Suggested data model

Choose names that fit the existing schema, but preserve these concepts:

- `EmailTemplate`: type (`INTERVIEW_INVITATION`, `REJECTION_THANK_YOU`), name,
  version, subject/body template, active flag, timestamps. Seed/default templates
  may be created by deterministic code if a migration seed is not appropriate.
- `OutboundEmail`: application, template type/version, recipient, sender,
  subject/body snapshot, status (`QUEUED`, `SENDING`, `SENT`, `FAILED`), confirmed
  by/time, provider/providerMessageId, attempts, lastError, sentAt, failedAt,
  timestamps. Add indexes and an idempotency uniqueness constraint for one normal
  confirmed send per application/template/business transition.

Do not duplicate queue status as a global pipeline status. Outbound status is a
delivery/audit state owned by outbound email.

## API/service/UI

- A preview service/route validates ownership, candidate email, current status,
  and renders a deterministic Vietnamese subject/body with candidate/job/company
  placeholders. Return a preview only.
- A confirm service/route revalidates all business rules server-side, persists the
  snapshot and durable queue job atomically, then schedules local drain for demo.
- Add provider boundary plus Gmail sender and fake provider for tests.
- Add `SEND_OUTBOUND_EMAIL` payload schema/key, handler, runner switch/type.
- Application detail shows communication history and a clear preview modal/panel
  only when the current HR-controlled status permits it. Confirmation must be a
  clear second step; show queued/sent/failed feedback and safe retry where valid.
- Keep candidate communication separate from AI evaluation UI.

## Tests and verification

Add focused tests for:

- preview allowed/blocked by application status and ownership
- missing/invalid candidate email
- preview has no database/queue side effect
- confirm snapshots and enqueues atomically
- double confirm/idempotency under concurrent requests
- no send from `SCREENED` or AI recommendation alone
- fake provider success, transient retry, permanent failure
- queue handler lifecycle and audit fields
- recruiter ownership and ADMIN behavior
- route validation where useful

Run Prisma format/validate/generate, migrations in test setup as appropriate, full
tests, TypeScript, lint, production build, and `git diff --check`. Report changed
files, validation results, and residual risks. Do not create a commit.
