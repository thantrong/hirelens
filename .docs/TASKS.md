# Implementation Tasks

## Current Phase

Phase 3 layout re-review: multi-column parsing and stable Phase 4 input.

Resolve `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` before Phase 4 AI Screening.

## Phase 1 Review Gate

Review source: `.docs/IMPLEMENTATION_REVIEW_BY_CODEX.md`

- [x] P1.1 Fix Git ignore rule hiding FileStorage source code.
- [x] P1.2 Remove client-controlled system actor from public status API.
- [x] P1.3 Validate AiEvaluation belongs to the decided Application.
- [x] P1.4 Require Resume before creating/enqueueing an upload Application.
- [x] Add focused tests for the four P1 findings.
- [x] Run full verification and fill in Agent Response in the review file.

## Phase 2 Functional Review Gate

Review source: `.docs/PHASE_2_REVIEW_BY_CODEX.md`

- [x] P1.1 Route every HR status transition through HrDecision history.
- [x] P1.2 Render only decisions allowed by the current Application status.
- [x] P1.3 Validate Job page filters and stop exposing internal errors.
- [x] Add focused regression tests for P1.1-P1.3.
- [x] Resolve P2 seed evaluation inconsistency.
- [x] Reject oversized uploads before buffering the file.
- [x] Run full verification and fill in Agent Response in the Phase 2 review.



## Phase 0 - Foundation (DONE)

Tasks:

- [x] Init Next.js (TypeScript, App Router, Tailwind).
- [x] Setup PostgreSQL (docker-compose, port 5433).
- [x] Setup Prisma 7 (driver adapter @prisma/adapter-pg) + schema + migration.
- [x] Seed data mau.
- [x] Cau truc folder (domain/services/infrastructure) + enums.ts.

## Phase 1 - Business MVP Without AI

Goal: he thong van chay duoc du chua co AI.

Tasks:

- [x] Choose stack (Next.js + Prisma + PostgreSQL + Auth.js + Zod).
- [x] Setup app project.
- [x] Setup PostgreSQL.
- [x] Setup Prisma.
- [x] Create database schema.
- [x] Create migration.
- [x] Seed sample data.
- [x] Implement auth (Auth.js credentials, JWT, role).
- [x] Implement Job CRUD (API + service, scope theo user).
- [x] Implement Candidate model (dedup theo email).
- [x] Implement Application model (central entity).
- [x] Implement Resume upload placeholder (atomic + PII-safe).
- [x] Implement Application list (pagination, filters, ranking sort).
- [x] Implement Application status update (canTransition).
- [x] Implement Recruiter notes.
- [x] Implement HR decision (history + status update).

## Phase 2 - GUI And Dashboard

Tasks:

- [x] Build login screen.
- [x] Build dashboard.
- [x] Build job list.
- [x] Build create job screen.
- [x] Build job detail screen.
- [x] Build upload CV screen.
- [x] Build candidate ranking table.
- [x] Build application detail page.
- [x] Add filters and sorting.
- [x] Add status badges.
- [x] Add empty/loading/error states.

## Phase 3 - Resume Parsing (IMPLEMENTED, RE-REVIEW REQUIRED)

Tasks:

- [x] Parse PDF resumes (pdfjs-dist legacy; `hasEOL` line reconstruction, verified on 7 real CVs).
- [x] Parse DOCX resumes (mammoth).
- [x] Store parsed text (`ResumeFile.parsedText`, cleanParsedText <= 200k chars).
- [x] Extract candidate name/email/phone where possible (best-effort; only fills missing/placeholder, skip email unique collision).
- [x] Update parse status (PENDING -> SUCCESS/FAILED; UPLOADED -> PARSED; retry via POST /api/applications/[id]/parse).
- [x] Show parsed text in application detail (+ error hygiene: only business messages on UI, detail logged server-side).
- [x] Drop `.doc` (OLE) from whitelist (backend, client accept, UI copy) - reject at upload, not parse.
- [x] Gate: 41 tests, lint, build, prisma validate, browser smoke (PDF/DOCX/.doc/fake-PDF/empty-image PDF).

## Phase 3 Re-review Gate

Review source: `.docs/PHASE_3_REVIEW_BY_CODEX.md`

- [x] Stop job titles/skills from being persisted as candidate full names (P1.1).
- [x] Add real parser fixture and service/RBAC/retry workflow tests (P1.2).
- [x] Allow Job + CV-only upload and auto-fill high-confidence Candidate fields (P1.3).
- [x] Add Candidate review/edit flow and explicit email-conflict handling (P1.3).
- [x] Mark unexpected parse/persistence failures as FAILED (P2.1).
- [x] Remove broken fake ResumeFile seed references - seed only users + jobs (P2.2).
- [x] Update README and pass the complete Phase 3 re-review gate (P2.3).

## Phase 3 Layout Re-review Gate

Review source: `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` (DONE - commit `phase3_layout_structured`)

- [x] Preserve PDF coordinates/font metadata and reconstruct columns/regions.
- [x] Keep filename-first full-name extraction as the accepted business rule.
- [x] Define structured/ordered resume input for Phase 4.
- [x] Extract spatial label/value fields such as location.
- [x] Persist parse warnings so they survive refresh/reopen.
- [x] Add an anonymized two-column Canva-style regression fixture.
- [x] Pass the full automated and browser re-review gate.

## Phase 4 - AI Screening

Tasks:

- [ ] Send JD + parsed CV text to AI.
- [ ] Receive structured JSON result.
- [ ] Validate AI result with schema validation.
- [ ] Store result in AiEvaluation.
- [ ] Update Application.currentScore.
- [ ] Update Application.currentRecommendation.
- [ ] Display AI summary and score in UI.
- [ ] Display matched/missing skills.
- [ ] Display reasoning.
- [ ] Display interview questions.

## Phase 5 - Polish And CV-ready

Tasks:

- [ ] Add seed data.
- [ ] Add README.
- [ ] Add screenshots.
- [ ] Add demo GIF/video.
- [ ] Deploy.
- [ ] Write case study.
- [ ] Add tests for critical flows.

## First Task For Copilot

Start with database design only.

1. Create or propose a Prisma schema for:
   - User
   - Job
   - Candidate
   - Application
   - ResumeFile
   - AiEvaluation
   - HrDecision
   - RecruiterNote

2. Include enums:
   - UserRole
   - JobLevel
   - JobStatus
   - ApplicationStatus
   - ParseStatus
   - FitRecommendation
   - HrDecisionType

3. Make Application the central entity.

4. Use JSON fields for structured AI output.

5. Do not build UI yet.

6. After schema, explain:
   - why each table exists
   - relationship between tables
   - what can be added in phase 2
