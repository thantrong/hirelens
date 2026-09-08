# Copilot Handoff

## Role

You are the coding agent in VS Code for this project.

Read these files first:

- `.docs/PHASE_3_TO_4_DESIGN.md` (current source of truth for Phase 3/4 boundary)
- `.docs/PHASE_4_GEMINI_DESIGN.md` (current provider and quota source of truth)
- `.docs/PHASE_4_DEEPSEEK_DESIGN.md` (current Phase 4 implementation source of truth)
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

Phase 3 gate is complete. Phase 4 now uses native Google Gemini
`gemini-3.5-flash-lite`, while all business logic remains behind `AiProvider`.
Structured output and evidence validation are mandatory. Google free tier may
use submitted data to improve products, so use only synthetic, anonymized or
explicitly consented CVs.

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

## Current Status (2026-08-14)

Phase 4 is implemented. Codex repaired provider configuration, concurrent
idempotency and Candidate patch review after taking over from the previous
agent. Read `.docs/PHASE_4_IMPLEMENTATION_REVIEW_BY_CODEX.md` for the exact
verification result.

The local `.env` selects `gemini` and remains gitignored. Gemini 3.5 Flash Lite
passed both live Phase 4 stages with structured output in about 4.7 seconds.
Gemini 3.6 Flash also passed in 7.9 seconds; Gemini 3.7 Flash was not selected
because repeated requests returned HTTP 503 high demand. Do not replace live
failures with fake scores.

Gemini-specific tests verify schema transport, secret-safe errors, input limits
and demo quotas. See the implementation review for the latest full test count.

## Optional Codex CLI Review

When architecture review is needed, run:

```bash
codex exec -C . -o .docs/CODEX_ARCHITECT_REVIEW.md "Review .docs/PROJECT_BRIEF.md and .docs/DATABASE_DESIGN.md for the AI CV Screening MVP. Focus on database design, entity relationships, MVP scope, and risks. Do not edit files."
```

Then read `.docs/CODEX_ARCHITECT_REVIEW.md` and apply the feedback carefully.
