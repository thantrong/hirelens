# Phase 4 Implementation Review by Codex

Date: 2026-08-14

## Verdict

Phase 4 is functionally complete at the provider-independent level. The AI
workflow, evidence validation, deterministic scoring, persistence, HR review
flow and UI are ready. The active provider is Google Gemini 3.5 Flash Lite.

## Repairs Applied During Takeover

1. Removed silent fallback to `FakeAiProvider` when `opencode-zen` is selected
   without an API key. Misconfiguration now returns a safe provider error and
   cannot create fake ranking scores.
2. Added validation for timeout, retry, temperature and token settings.
3. Added bounded retry delay for 429/5xx and transient network failures.
4. Added a partial unique PostgreSQL index so only one PENDING evaluation may
   exist for the same Application, prompt and input hash.
5. Moved Candidate patch decisions and writes into the success transaction so
   an `APPLIED` status always corresponds to an actual Candidate update.
6. Replaced direct patch writes in the API route with a service transaction.
   Only a `NEEDS_REVIEW` patch from the current SUCCESS evaluation is eligible.
7. Added explicit `REJECTED_BY_HR`, stale-field and email-conflict outcomes.
8. Added strict request validation and visible client errors for evaluation and
   patch actions.

## Verification

- Prisma migration deploy: pass on development and clean test databases.
- Prisma schema validation: pass.
- ESLint: pass.
- TypeScript: pass.
- Vitest: 14 files, 138 tests pass.
- Next.js production build: pass.
- Browser smoke: pass for initial, submit, persisted FAILED and retry states.
- Native Gemini structured output transport: pass with a minimal schema.
- Full Phase 4 live schema on Gemini 3.5 Flash Lite: pass in about 4.7 seconds
  with one Candidate patch and all six rubric criteria.
- Gemini 3.6 Flash: also passed the same workflow in about 7.9 seconds.
- Gemini 3.7 Flash: not selected because repeated calls returned HTTP 503
  `UNAVAILABLE` due to high demand.

## Gemini Runtime Update

- Provider/model: `google-gemini` / `gemini-3.5-flash-lite`.
- Model metadata reports 1,048,576 input tokens and 65,536 output tokens.
- Demo guard: 5 RPM, 250,000 TPM and 20 RPD, enforced in process.
- Per-stage input budget: 100,000 estimated tokens. Two stages remain below the
  minute quota with room for schemas and output; ordinary CVs are far smaller.
- Thinking level: `low`; output uses native `responseJsonSchema`.
- No automatic retry and no fallback model, protecting the small daily quota
  and preventing fake or silently incomparable scores.
- Real-CV smoke on Gemini 3.5 Flash Lite: SUCCESS with prompt v5. The provider
  now rebuilds evidence excerpts from model-selected source IDs, while the
  service still rejects unknown IDs and validates exact normalized text.
- The API key lives only in gitignored `.env`. Rotate it because it was shared
  in chat. Google free tier must not receive third-party CV PII without consent.

The live smoke used consented project-owner CV data. No SUCCESS score was saved,
and the Application ranking snapshot remained unchanged.

## Remaining External Gate

The project now selects `nemotron-3-ultra-free`. It passed both Phase 4 stages
on synthetic data: both Zod schemas parsed, all six rubric criteria were
present, evidence references were valid, and the service computed the total and
recommendation. The two-stage smoke took about 77 seconds, so provider timeout
is 120 seconds and transport retries are limited to one.

The final full-service smoke also passed in about 90 seconds. EvaluationService
persisted a SUCCESS evaluation, moved the synthetic Application from PARSED to
SCREENED, stored score 79 / POTENTIAL_FIT, kept six criteria and applied the
evidence-backed synthetic email patch. All smoke records were deleted afterward.

## Free Model Screening Result

| Model                         | Result                                                  |
| ----------------------------- | ------------------------------------------------------- |
| `nemotron-3-ultra-free`       | PASS: both schemas, evidence and full DB workflow       |
| `nemotron-3.5-lightning-free` | FAIL: reasoning in content, truncated before JSON       |
| `laguna-s-2.1-free`           | Unstable: trivial JSON passed, real schema returned 503 |
| `hy3-free`                    | FAIL: HTTP 200 but empty content                        |
| `ling-3.0-tiny-free`          | Unavailable: upstream 503                               |
| `big-pickle`                  | Rate limited: 429                                       |
| `mimo-v2.5-free`              | Rate limited: 429                                       |
| `deepseek-v4-flash-free`      | Rate limited: 429                                       |

`nemotron-3.5-lightning-free` was rejected for this workflow: OpenCode returned
HTTP 200 but the model emitted a long reasoning trace in `content`, ignored JSON
mode and was truncated before returning structured data. Rotate the API key
because it was shared in chat before this review.

For glyph-heavy PDFs, Phase 4 compacts reconstructed display text before the AI
call. A real 2,689-character CV was reduced from 394 tiny evidence objects to 33
stable line units without removing its text. Provider timeout is 75 seconds,
transport/schema retries are disabled for the free demo, and HR can retry
manually. This caps a normal two-stage attempt near 150 seconds instead of four
or more minutes.
