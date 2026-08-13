# Copilot Handoff

## Role

You are the coding agent in VS Code for this project.

Read these files first:

- `.docs/PHASE_3_TO_4_DESIGN.md` (current source of truth for Phase 3/4 boundary)
- `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` (targeted open findings)
- `.docs/PHASE_3_REVIEW_BY_CODEX.md` (resolved functional review/history)
- `.docs/PHASE_2_REVIEW_BY_CODEX.md` (resolved Phase 2 review)
- `.docs/IMPLEMENTATION_REVIEW_BY_CODEX.md` (resolved Phase 1 review)
- `.docs/PROJECT_BRIEF.md`
- `.docs/SYSTEM_DESIGN.md`
- `.docs/DATABASE_DESIGN.md`
- `.docs/TASKS.md`

## Current Instruction

Use `.docs/PHASE_3_TO_4_DESIGN.md` as the current product/technical boundary.
Phase 3 is deterministic intake: preserve content and provenance, prevent unsafe
cross-region merges, extract only validated universal fields and report
uncertainty. It is not required to understand every free-form CV section.

Phase 4 performs semantic resume understanding, proposes evidence-backed values
for missing Candidate fields, then evaluates the resume against the JD. The
service, not the model, validates evidence and computes the total score. Never
overwrite HR-entered data, never invent missing facts, and keep HR as the final
decision maker.

Finish the targeted Phase 3 gate before wiring the AI provider. Do not solve the
Canva regression with template-specific stopwords or OCR a PDF that already has
a usable text layer.

## Project

We are building HireLens, an AI CV Screening & Candidate Tracker.

Core flow:

```text
JD + multiple resumes -> resume parsing -> AI evaluation -> candidate ranking -> HR decision
```

## MVP

- HR creates Job/JD.
- HR uploads multiple CVs for a Job.
- System stores resume files and parsed text.
- System creates Candidate and Application records.
- Application is the central entity connecting Candidate and Job.
- AI will later generate score, recommendation, summary, matched skills, missing skills, reasoning, and interview questions.
- HR can view ranked candidates and decide Shortlist / Interview / Reject / Hold.
- HR can add recruiter notes.

## Important Rules

- Do not store match score on Candidate.
- Store `currentScore` and `currentRecommendation` on Application for fast filtering.
- Store full AI evaluation history in AiEvaluation.
- Use structured JSON fields for matchedSkills, missingSkills, strengths, weaknesses, interviewQuestions, rawResultJson.
- Do not implement model training in MVP.
- Do not build a full ATS too early.
- Do not build UI before the database schema is clear.

## Current Next Task

1. Finish only the targeted Phase 3 boundary: preserve parse provenance, prevent
   unsafe cross-region merge and emit uncertainty instead of forcing a template.
2. Report real-CV regression output and tests before marking the gate complete.
3. Then implement Phase 4 in the sequence defined in
   `.docs/PHASE_3_TO_4_DESIGN.md`, starting with versioned schemas, provider
   interface, evidence validation and deterministic scoring service.
4. Do not start with UI or a live paid provider. Use a fake provider to lock the
   workflow and tests first.

## Optional Codex CLI Review

When architecture review is needed, run:

```bash
codex exec -C . -o .docs/CODEX_ARCHITECT_REVIEW.md "Review .docs/PROJECT_BRIEF.md and .docs/DATABASE_DESIGN.md for the AI CV Screening MVP. Focus on database design, entity relationships, MVP scope, and risks. Do not edit files."
```

Then read `.docs/CODEX_ARCHITECT_REVIEW.md` and apply the feedback carefully.
