# Phase 4 Gemini Runtime Design

Date: 2026-08-14

## Decision

HireLens uses Google Gemini native `generateContent` with
`gemini-3.5-flash-lite`. It was selected after a complete two-stage structured
output smoke passed in about 4.7 seconds. Gemini 3.6 Flash also passed in 7.9
seconds; `gemini-3.7-flash` repeatedly returned 503 high demand. `AiProvider`
remains the boundary, so evaluation rules,
evidence validation, persistence and UI do not depend on Google.

## Request Contract

1. Stage 1 receives evidence units, current Candidate fields and parser warnings.
2. Stage 2 receives the verified Stage 1 facts, the same evidence units and a
   Job snapshot.
3. Both stages request `application/json` with a sanitized Zod JSON Schema.
4. CV/JD text is untrusted data. The model cannot choose weights, total score
   or final recommendation.
5. The service validates Zod shape and every evidence source/excerpt before
   persisting SUCCESS.

Gemini selects evidence `sourceIds`; the provider adapter canonicalizes each
excerpt from those exact input units before domain validation. Known IDs are
deduplicated and placed in document order, empty Candidate patches are dropped,
and unknown IDs are left untouched so validation rejects them. This prevents a
small model from paraphrasing citations without weakening source provenance.

## Capacity And Quota

- Model input context: 1,048,576 tokens.
- Model output limit: 65,536 tokens.
- Demo quota configuration: 5 requests/minute, 250,000 tokens/minute and
  20 requests/day.
- HireLens per-stage input cap: 100,000 estimated tokens. A complete two-stage
  run therefore stays below the configured TPM budget.
- Token estimation is conservative (`ceil(characters / 3)`).
- The local limiter is process-scoped and is a demo guard, not a distributed
  production rate limiter. Restarting the server resets its counters; Google
  remains the authoritative quota enforcer.

## Failure Policy

- No fallback to FakeAiProvider or another model.
- No automatic retry in the demo because one evaluation already uses two of
  the twenty daily requests.
- 429 becomes `AI_RATE_LIMITED`; timeout, 5xx and network failures become safe
  provider errors. Raw provider bodies and CV text are not logged or persisted
  as error messages.
- HR retries manually. A failed run never changes ranking or creates a score.

## Privacy

CVs contain personal information. The free Gemini tier may use submitted data
to improve Google products. Use synthetic/anonymized data or obtain explicit
candidate consent. For real recruitment, move to a paid tier with appropriate
data controls and retention agreements.

## Environment

Required: `AI_PROVIDER=gemini`, `GEMINI_API_KEYS` (or legacy
`GEMINI_API_KEY`), and
`GEMINI_MODEL=gemini-3.5-flash-lite`. Quota and timeout defaults are documented in
`.env.example`. Secrets must remain only in gitignored `.env`.
