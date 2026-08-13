# Copilot Handoff

## Role

You are the coding agent in VS Code for this project.

Read these files first:

- `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` (current blocking review; read first)
- `.docs/PHASE_3_REVIEW_BY_CODEX.md` (current blocking review; read first)
- `.docs/PHASE_2_REVIEW_BY_CODEX.md` (resolved Phase 2 review)
- `.docs/IMPLEMENTATION_REVIEW_BY_CODEX.md` (resolved Phase 1 review)
- `.docs/PROJECT_BRIEF.md`
- `.docs/SYSTEM_DESIGN.md`
- `.docs/DATABASE_DESIGN.md`
- `.docs/TASKS.md`

## Current Instruction

Phase 3 workflow review has been resolved, but the layout re-review is now
blocking Phase 4. Resolve every P1 finding in
`.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` before treating parsed resume text as
stable AI input. Preserve PDF coordinates/regions, keep filename-first full-name
extraction as the accepted business rule, and add an anonymized two-column
regression fixture. Do not solve the Canva CV by adding more stopwords or
OCR-ing a PDF that already has a text layer.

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

## First Task

Create a Prisma + PostgreSQL database schema with enums and relationships.

After schema, explain:

- why each table exists
- how the tables relate to each other
- which tables are MVP and which are phase later
- any risks or improvements

## Optional Codex CLI Review

When architecture review is needed, run:

```bash
codex exec -C . -o .docs/CODEX_ARCHITECT_REVIEW.md "Review .docs/PROJECT_BRIEF.md and .docs/DATABASE_DESIGN.md for the AI CV Screening MVP. Focus on database design, entity relationships, MVP scope, and risks. Do not edit files."
```

Then read `.docs/CODEX_ARCHITECT_REVIEW.md` and apply the feedback carefully.
