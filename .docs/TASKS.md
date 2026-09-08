# Implementation Tasks

## Current Phase

Phase 4 AI Screening implementation and provider smoke verification.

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
- [x] Implement Candidate snapshot rieng cho tung CV/Application; cho phep trung email/phone.
- [x] Implement Application model (central entity).
- [x] Implement Resume upload placeholder (atomic + PII-safe).
- [x] Support selecting and uploading up to 20 CVs in one batch with per-file progress and partial failure handling.
- [x] Automatically run parse and AI evaluation after each uploaded CV; no per-CV manual trigger required.
- [x] Add row selection and bulk delete, re-parse and re-evaluate actions on the application ranking table.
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

## Phase 3 - Resume Intake (TARGETED RE-REVIEW)

Boundary source: `.docs/PHASE_3_TO_4_DESIGN.md`

Tasks:

- [x] Parse PDF resumes (pdfjs-dist legacy; `hasEOL` line reconstruction, verified on 7 real CVs).
- [x] Parse DOCX resumes (mammoth).
- [x] Store parsed text (`ResumeFile.parsedText`, cleanParsedText <= 200k chars).
- [x] Extract candidate name/email/phone where possible (best-effort; chi dien field dang trong cua snapshot hien tai).
- [x] Update parse status (PENDING -> SUCCESS/FAILED; UPLOADED -> PARSED; retry via POST /api/applications/[id]/parse).
- [x] Show parsed text in application detail (+ error hygiene: only business messages on UI, detail logged server-side).
- [x] Drop `.doc` (OLE) from whitelist (backend, client accept, UI copy) - reject at upload, not parse.
- [x] Gate: 41 tests, lint, build, prisma validate, browser smoke (PDF/DOCX/.doc/fake-PDF/empty-image PDF).

## Phase 3 Re-review Gate

Review source: `.docs/PHASE_3_REVIEW_BY_CODEX.md`

- [x] Stop job titles/skills from being persisted as candidate full names (P1.1).
- [x] Add real parser fixture and service/RBAC/retry workflow tests (P1.2).
- [x] Allow Job + CV-only upload and auto-fill high-confidence Candidate fields (P1.3).
- [x] Add Candidate review/edit flow; khong merge cac CV chi vi trung email/phone (P1.3).
- [x] Mark unexpected parse/persistence failures as FAILED (P2.1).
- [x] Remove broken fake ResumeFile seed references - seed only users + jobs (P2.2).
- [x] Update README and pass the complete Phase 3 re-review gate (P2.3).

## Phase 3 Layout Re-review Gate (RESOLVED - aligned to PHASE_3_TO_4_DESIGN.md)

Review source: `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` + `.docs/DESIGN_COMPLIANCE_REVIEW.md`

- [x] Preserve PDF page/block metadata and prevent unsafe cross-region merging (partitionColumns gap-based, same-column spatial).
- [x] Keep filename-first full-name extraction as the accepted business rule.
- [x] Define parse artifact `ResumeParseArtifact` (schemaVersion/parserVersion/rawText/displayText/blocks+id+regionId/regionOrderCandidates/deterministicFields+sourceBlockIds/warnings).
- [x] Ensure ambiguous spatial fields stay unset/reviewable instead of auto-persisting unrelated text (same-column + field validation + multi-line location).
- [x] Persist parse warnings so they survive refresh/reopen.
- [x] Add template-agnostic regression coverage for distant same-Y blocks and uncertain layouts (15 layout tests).
- [x] Pass the targeted automated (87 tests, lint, build, prisma validate) and browser re-review gate (real CV re-parse + Parse Artifact view).
- [x] Remove Phase 3 section-splitting (StructuredResume) - moved to Phase 4 (AI) per design; UI shows deterministicFields, not semantic sections.

## Phase 4 - AI Screening

Design sources:

- `.docs/PHASE_3_TO_4_DESIGN.md` (business boundary)
- `.docs/PHASE_4_DEEPSEEK_DESIGN.md` (implementation source of truth)

Tasks:

- [x] Define versioned Zod schemas for resume understanding, evidence and JD screening.
- [x] Create `AiProvider` interface plus deterministic fake provider for tests.
- [x] Send Job snapshot + Phase 3 parse artifact to AI; treat CV/JD as untrusted data.
- [x] Verify evidence block IDs/excerpts and reject unsupported AI facts.
- [x] Propose Candidate patches only for missing fields; auto-apply only validated HIGH-confidence patches.
- [x] Extract flexible resume facts without requiring every CV to have fixed sections.
- [x] Score each rubric criterion; calculate total score in EvaluationService, not in the model.
- [x] Validate and store append-only AiEvaluation with input/model/prompt/schema versions.
- [x] Implement idempotency by inputHash, partial unique PENDING index and safe manual retry.
- [x] Transactionally update current evaluation, Application score/recommendation and PARSED -> SCREENED.
- [x] Display summary, score breakdown, matched/missing requirements, evidence, warnings and interview questions.
- [x] Display AI field suggestions that require HR confirmation.
- [x] Test malformed output, fake evidence, provider failure, concurrent duplicate run, RBAC and patch conflicts.
- [x] Add native Gemini `generateContent`, structured output schemas and local
  5 RPM / 250k TPM / 20 RPD demo guard.
- [x] Complete a successful two-stage live smoke with
  `gemini-3.5-flash-lite`: both schemas, one Candidate patch and all six rubric
  criteria passed in 4.7s.

## Phase 5 - Polish And CV-ready

Tasks:

- [ ] Add seed data.
- [ ] Add README.
- [ ] Add screenshots.
- [ ] Add demo GIF/video.
- [ ] Deploy.
- [ ] Write case study.
- [ ] Add tests for critical flows.

## Current Task For Copilot

1. Read `.docs/PHASE_4_GEMINI_DESIGN.md` and
   `.docs/PHASE_4_IMPLEMENTATION_REVIEW_BY_CODEX.md` before changing Phase 4.
2. Do not silently fall back to FakeAiProvider or another live model.
3. Keep real third-party CV data off free tier without explicit consent.
   `gemini-3.7-flash` remains disabled after repeated 503 high-demand responses.
