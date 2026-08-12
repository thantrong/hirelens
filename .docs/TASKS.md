# Implementation Tasks

## Current Phase

Phase 1: Business MVP and database design - REVIEW BLOCKED.

Build the system so it works without AI first, then add AI screening later.

## Phase 1 Review Gate

Review source: `.docs/IMPLEMENTATION_REVIEW_BY_CODEX.md`

- [ ] P1.1 Fix Git ignore rule hiding FileStorage source code.
- [ ] P1.2 Remove client-controlled system actor from public status API.
- [ ] P1.3 Validate AiEvaluation belongs to the decided Application.
- [ ] P1.4 Require Resume before creating/enqueueing an upload Application.
- [ ] Add focused tests for the four P1 findings.
- [ ] Run full verification and fill in Agent Response in the review file.

Do not start Phase 2 until this gate is complete.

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

- [ ] Build login screen.
- [ ] Build dashboard.
- [ ] Build job list.
- [ ] Build create job screen.
- [ ] Build job detail screen.
- [ ] Build upload CV screen.
- [ ] Build candidate ranking table.
- [ ] Build application detail page.
- [ ] Add filters and sorting.
- [ ] Add status badges.
- [ ] Add empty/loading/error states.

## Phase 3 - Resume Parsing

Tasks:

- [ ] Parse PDF resumes.
- [ ] Parse DOCX resumes.
- [ ] Store parsed text.
- [ ] Extract candidate name/email/phone where possible.
- [ ] Update parse status.
- [ ] Show parsed text in application detail.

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
