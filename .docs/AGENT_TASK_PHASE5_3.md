# Agent task: Phase 5.3 Gmail inbound CV intake

Read `.docs/PHASE_5_IMPLEMENTATION_PLAN.md`, current Prisma schema, durable queue,
upload/storage services, auth/RBAC, UI, and tests before editing. The working tree
contains intentional uncommitted Phase 1-5.2 changes. Preserve everything; do not
commit, revert, reset, or delete unrelated work.

Implement the Gmail inbound CV intake MVP:

1. Add minimal Prisma enums/models for `InboundEmail` and `EmailAttachment`.
   Persist recruiter/mailbox ownership, provider, provider message ID, sender,
   recipients, subject, received time, processing/match state, matched Job,
   errors, attachment metadata, SHA-256, private storage key, and created
   Application when processed.
2. Add safe uniqueness constraints:
   `(provider, mailboxAddress, providerMessageId)` for email and
   `(inboundEmailId, sha256)` for attachments. Add useful status/job/recruiter
   indexes. Migration must only add schema and preserve existing data.
3. Create an `InboxProvider` interface and Gmail API implementation boundary.
   Use OAuth refresh-token exchange and Gmail REST with `fetch`; never use an
   email password. Keep credentials server-only and document env names in
   `.env.example`. Tests must use a fake provider and no real Google requests.
4. Gmail fetch must safely traverse MIME parts, download PDF/DOCX attachments,
   enforce the existing max size/type/magic-byte rules, and persist each valid
   file privately. Ignore inline images and unsupported attachments with an
   explicit recorded reason; never execute attachment content.
5. Sync is idempotent. Persist/reuse provider messages and attachment hashes.
   One malformed email/attachment must not abort the rest of the sync batch.
6. Match Job deterministically in this order: explicit configured alias/token,
   subject token, filename convention, conservative exact normalized job title.
   Do not use AI in this MVP. Ambiguous/unmatched email remains in a visible HR
   classification queue; never silently discard it.
7. Enqueue `PROCESS_INBOUND_EMAIL` durably. Add its runner handler. Processing a
   matched valid attachment must create a separate Candidate snapshot,
   Application, and ResumeFile using existing validation/storage conventions,
   then enqueue the existing parse -> evaluation chain. Do not duplicate parser
   or AI logic.
8. Add authenticated routes for: sync Gmail, list inbound items, and manually
   assign an unmatched item to an authorized OPEN Job and enqueue processing.
   Enforce recruiter ownership and ADMIN behavior consistently.
9. Add a compact Vietnamese `/applications/inbound` operations page with:
   unmatched, processing, completed, and failed filters; sender/subject/time;
   attachment summary; matched Job; manual Job assignment; retry where valid.
   Add a restrained navigation entry. Follow current design system, >=12px text,
   keyboard focus, responsive layout, stable dimensions, and no nested cards.
10. Add focused tests for MIME traversal, OAuth/provider failure mapping,
    message/attachment dedup, ambiguous matching, ownership, batch isolation,
    manual assignment, queue handler, and parse-job chaining.

Do not implement outbound candidate email, AI-written email, Calendar, or
self-scheduling. Do not email AI screening results. Do not add another global
Application pipeline status. Do not log tokens, raw credentials, or full CV text.

Run Prisma generate/validate, full tests, TypeScript, lint, build, and diff check.
At the end summarize changed files, validation, configuration needed, and risks.
