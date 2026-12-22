<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:hirelens-context -->

# HireLens — project context

AI CV screening & candidate tracker. Business MVP (Phase 0–1) is done; AI comes later (Phase 4).

## Stack (verified)

- Next.js 16.3.0 (App Router, TS strict, `src/` dir, alias `@/*`), React 19
- Prisma 7.9.1 + PostgreSQL 16 (Docker `hirelens-db`, port 5433)
  - **Prisma 7 requires driver adapter**: `new PrismaPg({connectionString})` + `new PrismaClient({adapter})`
  - Config in `prisma.config.ts` (NOT package.json#prisma); generator `prisma-client` outputs `src/generated/prisma`
  - Client import: `@/generated/prisma/client`
- Auth.js v5 (credentials, JWT, role in session), zod 4, bcryptjs, vitest (tests)

## Commands

```bash
npm run dev          # dev server (localhost:3000)
npm test             # unit + integration (can PostgreSQL local)
npm run test:unit    # khong can DB
npm run test:integration # database tam, tach biet moi lan chay
npm run typecheck   # next typegen + tsc --noEmit
npm run lint         # eslint
npm run build        # next build
npx prisma migrate dev   # tao migration
npx prisma db seed       # seed demo data
docker compose up -d     # start postgres
```

## Architecture

4 layers: `src/app/api` (routes) → `src/services` (use cases) → `src/domain` (pure: enums, transitions, AI types) → `src/infrastructure` (storage, queue).
RBAC single-tenant: RECRUITER scoped by `createdById`; ADMIN sees all.
State machine (`src/domain/transitions.ts`): system (`UPLOADED→PARSED→SCREENED`) only from internal workflow; HR only sets `SHORTLISTED/INTERVIEW/REJECTED/HOLD`. Public status endpoint is HR-only, actor is never taken from client.
See `.docs/SYSTEM_DESIGN.md` for full design (10 ADRs) and `.docs/IMPLEMENTATION_REVIEW_BY_CODEX.md` for review status.

## Test accounts

- `admin@hirelens.dev` / `password123` (ADMIN)
- `recruiter@hirelens.dev` / `password123` (RECRUITER)

## Gotchas

- zsh glob: quote paths containing `[id]` (e.g. `"src/app/api/applications/[id]/status/route.ts"`).
- Upload is atomic: file saved to disk first, then one DB transaction; disk rolled back on failure.
- Resume validation checks magic bytes (not just client MIME); allowed: pdf/doc/docx, max 10MB.

<!-- END:hirelens-context -->


## Backend verification — Personal AI Harness

- Follow the code map and boundaries in [`.docs/BACKEND_HARNESS.md`](.docs/BACKEND_HARNESS.md).
- Before a substantial edit, state the goal, acceptance criteria and baseline. Reproduce
  bugs before changing behavior; keep changes narrow and preserve API, RBAC and state
  machine contracts unless the task explicitly changes them.
- Review `.harness/checks.json` and scripts. Only the owner may approve the plan fingerprint
  using the Personal AI Harness helper. Run the reviewed plan with `pah.py verify`, or
  run its commands directly if the helper isn't installed. Any failed/skipped check is
  reported; do not weaken tests or claim acceptance without evidence.
- Use only synthetic fixtures and isolated test databases. Do not run tests against
  `DATABASE_URL` or real accounts/providers. Never deploy or merge automatically.
- Stop after two repeated failures without new evidence; summarize the cause,
  changes, results, remaining risks and next step.
