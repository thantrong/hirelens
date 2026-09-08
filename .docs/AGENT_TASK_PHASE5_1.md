# Agent task: Phase 5.1 foundation and operational dashboard

Read `.docs/PHASE_5_IMPLEMENTATION_PLAN.md`, the current Prisma schema, services,
tests, and UI before editing. The working tree contains intentional changes from
the user and other agents: preserve them and do not commit or revert anything.

Implement only the following scope:

1. Add Application view tracking fields: `firstViewedAt`, `lastViewedAt`, and
   nullable `firstViewedById`, with the correct User relation and useful indexes.
2. Create a safe Prisma migration. Do not reset or delete existing data.
3. Mark an application viewed when an authenticated recruiter opens the detail
   page. Keep reads from unrelated API/list views from marking it viewed.
4. Implement operational dashboard metrics directly from current tables:
   unviewed, processing, ready for review, failed, shortlisted, and interview.
5. Add a compact processing funnel. Dashboard metrics must link to filtered
   application lists; add only the minimal filter support needed.
6. Preserve the existing design system, Vietnamese UI, minimum 12px text,
   responsive layout, keyboard focus, and stable dimensions.
7. Add focused service/domain tests. Run Prisma generate, relevant tests,
   TypeScript, and lint where possible.

Do not implement queue, Gmail, inbound email, or outbound email in this task.
Do not send candidate email. Do not introduce a duplicate pipeline status.

At the end, summarize changed files, tests run, failures, and remaining risks.
