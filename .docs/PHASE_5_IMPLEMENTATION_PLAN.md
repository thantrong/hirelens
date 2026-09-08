# HireLens Phase 5 Implementation Plan

## Goal

Turn HireLens into an operational ATS demo that can receive CVs, process them
reliably, present a review inbox to HR, and send HR-approved recruitment email.

## Non-negotiable decisions

- AI output is internal advice. Never email an AI screening result to a candidate.
- HR remains the final decision maker for shortlist, interview, hold, and reject.
- Keep `Application.status`, `ResumeFile.parseStatus`, and
  `AiEvaluation.status` separate. Do not add a duplicate global pipeline enum.
- Add a dedicated status only for inbound email processing and background jobs.
- Do not use untracked server-side fire-and-forget work. Background processing
  must be represented by durable database jobs with idempotency, retry, and
  observable errors. Redis/BullMQ may replace the database runner later.
- Keep the operational dashboard in Phase 5.
- Use Gmail API OAuth for the intended inbox integration. Provider code must be
  behind an interface so a demo adapter can be tested without Google credentials.
- Candidate communication is sent only after explicit HR preview/confirmation.

## Phase 5.1 - Operational dashboard

- Add `firstViewedAt`, `lastViewedAt`, and `firstViewedById` to Application.
- Mark an application viewed from its authenticated detail page.
- Show counts for: new/unviewed, processing, ready for review, failed, shortlisted,
  and interview.
- Show a compact processing funnel and rates by date range/job.
- Dashboard metrics must link to the corresponding filtered application list.
- For MVP, calculate directly from indexed operational tables. Do not add an
  event/read model yet.

## Phase 5.2 - Durable processing jobs

- Add a database-backed processing job model and runner abstraction.
- Jobs: `PARSE_RESUME`, `EVALUATE_APPLICATION`, `PROCESS_INBOUND_EMAIL`,
  `SEND_OUTBOUND_EMAIL`.
- Persist status, attempts, max attempts, next run time, lock time, error, and a
  unique idempotency key.
- Upload creates Application/ResumeFile and enqueues parse atomically where
  possible. Parse success enqueues evaluation.
- One failure must not block other CVs. Retry only transient failures.
- API endpoints return promptly with current queued state.
- Keep an inline drain option for local demo/testing, but every task must first be
  recorded durably.

## Phase 5.3 - Gmail inbound CV intake

- Create an `InboxProvider` interface and Gmail OAuth implementation boundary.
- Persist `InboundEmail` and `EmailAttachment` metadata.
- Deduplicate provider messages by provider + mailbox + provider message ID.
- Deduplicate attachments within an email by inbound email ID + SHA-256.
- Accept PDF/DOCX attachments only and reuse existing upload validation/storage.
- Match Job in order: explicit alias/address, subject token, filename convention,
  then deterministic rules. AI may be an optional fallback only.
- Unmatched messages remain visible in an HR classification queue; never discard.
- Creating an Application enqueues the same parse/evaluation pipeline as uploads.

## Phase 5.4 - HR review inbox

- Views: unviewed, ready for review, processing, and failed.
- Keep current bulk operations and evidence-first evaluation presentation.
- Do not add saved filters in the MVP.

## Phase 5.5 - Recruitment email

- Persist email templates and outbound email attempts.
- MVP templates: interview invitation and rejection/thank-you.
- Require HR preview and confirmation before enqueueing delivery.
- Record sender, confirmer, recipient, subject/body snapshot, provider message ID,
  sent/failed timestamps, attempt count, and error.
- Do not send mail on `SCREENED` or from an AI recommendation alone.
- Provider code lives behind an interface; tests use a fake provider.
- Interview self-scheduling and calendar sync are follow-up work after the basic
  confirmed email flow is stable.

## Implementation order

1. Schema additions, indexes, migration, and domain contracts.
2. Dashboard/view tracking.
3. Durable job repository, runner, and upload pipeline integration.
4. Inbox provider boundary, inbound persistence, deduplication, matching, and UI.
5. Outbound provider boundary, templates, preview/confirm workflow, and UI.
6. Cross-feature review, tests, typecheck, lint, build, and browser verification.

## Deferred

- AI-written candidate email.
- Automatic rejection or shortlist.
- Full analytics read model/event sourcing.
- Saved filters.
- Google/Outlook Calendar synchronization.
- Candidate self-scheduling portal.
- Redis/BullMQ deployment, until the database-backed queue is measured as
  insufficient.
