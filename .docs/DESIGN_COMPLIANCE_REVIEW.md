# Phase 3 Design Compliance Review

Reviewed against `.docs/PHASE_3_TO_4_DESIGN.md` Sections 2–3. Scope was limited to the requested Phase 3 files. No source code was edited. Findings reflect the latest on-disk state observed on 2026-08-13; several reviewed files changed concurrently during the review.

## Verdict

**NOT COMPLIANT / completion gate not met.** The latest core code has moved toward the correct Phase 3 boundary and now constructs a nominal `resume-parse-v1` artifact, but provenance/regions are invalid, raw-text preservation and layout safety are incomplete, OCR-quality handling is absent, HR fields remain vulnerable to a race, and the UI/tests are still wired to the removed semantic-section contract.

## Findings by severity

### CRITICAL-1 — Artifact persistence is not deployable in the reviewed state

- `parse.service.ts:172-192` constructs and writes `parseArtifact`; `schema.prisma:168` declares it.
- The focused test setup applied only `20260813013758_phase3_layout_structured`, which creates the older `structuredResume` shape; no migration for `parseArtifact` was present/applied.
- On a migration-built database, the write at `parse.service.ts:192` will fail, leaving parsing unable to complete successfully.
- The generated artifact has no runtime/Zod validation before persistence, so the JSON column does not enforce the Section 3 contract.

### HIGH-1 — Block/region provenance is nominal but invalid

- PDF blocks receive deterministic parse-local IDs (`b0`, `b1`, ...) in `assignBlockIds` (`resume-layout.ts:224-230`), but DOCX returns `blocks: []` (`resume-parser.ts:91-100`).
- Region IDs are never assigned: `assignBlockIds` copies `b.regionId` unchanged. `buildLayoutArtifact` therefore names every group on a page `p<page>-x` (`resume-layout.ts:246-260`), collapsing full-width/left/right regions into one candidate.
- `toDeterministicFields` receives `parsedDoc.blocks`, not `layout.blocks` (`parse.service.ts:169`), so those blocks have no generated IDs. `blockIdsForValue` can emit `""` as a source ID (`resume-parsing.ts:438-471`).
- Matching uses `value.includes(block.text)`, so common blocks such as `Email: a@x.com` and normalized URLs/phones often produce no evidence even if IDs were present.
- Result: `blocks`, `regionOrderCandidates`, and `sourceBlockIds` do not provide trustworthy Phase 4 evidence.

### HIGH-2 — No-silent-cross-region-merge and uncertain-layout gates are incomplete

- `groupBlocksIntoLines` groups solely by Y tolerance and then joins with spaces (`resume-layout.ts:65-81`). If two-column detection fails, distant same-Y blocks are silently merged.
- Column detection requires at least four distinct X starts and two blocks per side (`resume-layout.ts:94-127`), so sparse/mixed layouts fall back to the unsafe single-column path without `LAYOUT_ORDER_UNCERTAIN`.
- The warning is emitted only when the heuristic positively classifies two columns (`resume-layout.ts:246-265`), not whenever order is genuinely uncertain.
- The existing regression test covers only successful two-column detection; it has no sparse/ambiguous-layout case.

### HIGH-3 — OCR/text-layer quality policy is absent

- There is no text-layer quality score, configurable threshold, `TEXT_LAYER_LOW_QUALITY`, or `OCR_RECOMMENDED` behavior.
- Empty text is marked `FAILED` with a message (`parse.service.ts:91-96`) rather than persisting the specified warnings/fallback recommendation.
- Poor but non-empty text is accepted as success with no warning.
- No OCR runs, which avoids OCR on usable PDFs, but the required empty/poor detection and gated fallback path are not implemented.

### HIGH-4 — “Never overwrite HR-entered fields” has a TOCTOU race

- Empty-field checks use the Candidate snapshot read before parsing (`parse.service.ts:45-49,134-165`).
- The later transaction updates `candUpdate` unconditionally (`parse.service.ts:185-201`) without re-reading/conditionally updating fields that are still empty.
- An HR edit made while parsing is in progress can therefore be overwritten. The same issue applies to the placeholder-name check.

### HIGH-5 — Boundary cleanup is incomplete across UI and tests

- Latest `resume-layout.ts` no longer contains the former `buildStructuredResume` section splitter. This is the correct Section 2 direction.
- `tests/resume-layout.test.ts:106-130` still imports/tests `buildStructuredResume` and explicitly requires profile/skills/education/projects recognition. This is a Phase 4 responsibility and the test should be removed/replaced with artifact-preservation tests.
- `page.tsx:171-179,318-395` still reads and renders `structuredResume` and semantic sections, while the latest Prisma model has only `parseArtifact`.
- The section/title/skill keyword sets remaining in `resume-parsing.ts:63-108` are used to reject false full-name candidates, not to split sections; they do not independently violate the boundary.

### MEDIUM-1 — `rawText` is not raw and the no-lost-text guarantee is unproven

- Artifact `rawText` is assigned `parsedDoc.orderedText` (`parse.service.ts:175`), which has already been reordered, line-grouped, trimmed, space-joined, and letter-spacing-normalized.
- `displayText` is additionally truncated to 200,000 characters by `cleanParsedText` (`resume-parsing.ts:47-55`).
- PDF source blocks partly preserve original text, but DOCX has no blocks; therefore the artifact cannot always reconstruct/verify all extracted text.
- The current test checks only a few expected substrings, not a bijection/count showing every input block survives.

### MEDIUM-2 — HIGH validation is regex recognition, not robust field validation

- Email, phone, LinkedIn, and GitHub are marked HIGH directly after regex matches (`resume-parsing.ts:10-22,211-235`).
- Email/URL patterns are unanchored and no parsed/normalized value is passed through a dedicated validator; LinkedIn/GitHub matches may be substrings and are promoted to canonical HTTPS URLs.
- Portfolio is correctly limited to MEDIUM, but the contract still requires validated URL evidence before any URL is HIGH.

## Section 3 output-contract matrix

| Contract member | Status | Evidence |
|---|---|---|
| `schemaVersion` | Present | Literal `resume-parse-v1` in `parse.service.ts:173` |
| `parserVersion` | Present | `PARSER_VERSION` in `resume-parser.ts:16-17` |
| `rawText` | Partial/incorrect semantics | Present, but it is reordered/normalized text |
| `displayText` | Present | Cleaned `text` in `parse.service.ts:176` |
| `blocks` + stable `id` | Partial | PDF IDs exist in artifact; DOCX empty; evidence uses pre-ID blocks |
| `regionOrderCandidates?` | Present but invalid | All inferred regions default to the same `pN-x` ID |
| `deterministicFields` | Present but provenance invalid | All seven names supported; source IDs are empty/missing |
| `warnings` | Partial | Layout/email conflict only; quality/OCR warnings missing |
| Persistence | Schema/service only | JSON field declared/written; migration missing in verified DB path |

## Deterministic-field coverage

- `fullName`: filename policy is preferred, with content fallback; confidence exists. Source block provenance is unreliable and filename-only evidence has no separate source representation.
- `email`, `phone`, `linkedinUrl`, `githubUrl`: extracted with confidence, but HIGH validation and source IDs are insufficient.
- `location`: label/spatial or same-line extraction with confidence; source IDs remain insufficient.
- `portfolioUrl`: extracted as MEDIUM; source IDs remain insufficient.
- All seven fields are represented in `DeterministicFieldName`, but the completion requirement is not met until valid `sourceBlockIds` accompany CV-derived values.

## Completion-gate status

- No lost text: **FAIL / unproven**.
- No silent cross-region merge: **FAIL**.
- Uncertain layout warning: **PARTIAL**.
- Email/phone/URL validated before HIGH: **PARTIAL / FAIL for robust validation**.
- Never overwrite HR fields: **PARTIAL; race permits overwrite**.
- Free-form CV parses without recognized sections: **PASS for non-empty supported PDF/DOCX**; section recognition is not required by the service.
- OCR only for empty/poor text: **INCOMPLETE**; OCR never runs and quality/fallback gating is absent.
- Tests/schema: **FAIL overall**. `npx prisma validate` passed, but `npx vitest run tests/resume-layout.test.ts` failed (1/12) because `buildStructuredResume` no longer exists; the applied migrations also lacked `parseArtifact`.

## Required compliance actions (no implementation performed)

1. Add/verify the `parseArtifact` migration and validate the artifact shape before persistence.
2. Assign real per-page region IDs, build candidates from those IDs, and derive deterministic evidence from the same ID-bearing block array.
3. Preserve true extraction-order `rawText`; prevent same-Y distant merges and warn on ambiguous/sparse layouts.
4. Add text-layer quality scoring plus low-quality/OCR warnings and a threshold-gated OCR interface/path.
5. Make Candidate writes conditional on fields still being empty inside the transaction.
6. Remove stale `StructuredResume` UI/test expectations; replace them with contract, provenance, no-loss, ambiguous-layout, free-form, validator, OCR-gate, and HR-race tests.
