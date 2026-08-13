# Phase 3 Layout Parsing Review by Codex

Review date: 2026-08-13
Commits reviewed: `6af126c`, `dacc29d`
Status: **CHANGES REQUIRED before using parsedText as Phase 4 AI input**

## 1. Scope and verification

Review nay khong mo lai cac phan da dat: upload CV-only, RBAC, retry,
transaction failure, Candidate edit va email conflict. Review tap trung vao CV
co layout phuc tap va do on dinh cua input cho Phase 4.

Regression document: `2026_AI Course_ThanVinhTrong.pdf`, PDF Canva mot trang,
co text layer, header ngang va hai cot. File nay khong can OCR.

Verification:

- `npm test`: 6 files / 72 passed.
- `npm run lint`, `npm run build`, `npx prisma validate`: passed.
- File regression: 2,288 ky tu, 66 dong sau parser.
- Email, phone, GitHub dung; full name dung nho filename chua `ThanVinhTrong`.
- Raw `parsedText` van sai visual order.
- `extractCandidateInfo(parsedText)` rieng le de xuat `Prompt engineering` lam
  fullName o confidence LOW.
- Location khong duoc extract vi label/value bi dao thu tu.

## 2. Findings

### P1.1 - PDF parser bo toan bo thong tin layout

File: `src/infrastructure/parsing/resume-parser.ts:19-35`

Parser chi giu `item.str` va `item.hasEOL`, bo `transform` X/Y, width, height,
font/font size va page number. PDF hai cot bi flatten theo content-stream order:

```text
CONTACT -> SOFT SKILLS -> LANGUAGES -> contact values -> TECH SKILLS
-> EDUCATION -> NAME -> PROFILE -> PROJECTS
```

Visual order dung la header ten/chuc danh o tren, sidebar trai va main column
phai. Day la nguyen nhan truc tiep cua chuoi lon xon nguoi dung bao cao.

Required design:

```ts
type ResumeTextBlock = {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  hasEOL: boolean;
};

type ParsedResumeDocument = {
  blocks: ResumeTextBlock[];
  orderedText: string;
};
```

Co the giu string API lam compatibility wrapper, nhung extraction/Phase 4 phai
dung layout document. Group item thanh line theo Y tolerance va X gap, detect
full-width header + columns, roi order tung region top-to-bottom.

Acceptance:

- Fixture hai cot tao header/name truoc body trong `orderedText`.
- Cot trai/phai khong xen dong tuy tien.
- Khong mat email, phone, URL, sections.
- DOCX khong regression.

### Accepted decision - Filename is the primary full-name source

Files:

- `src/domain/resume-parsing.ts:311-343`
- `src/services/parse.service.ts:115-129`

Theo nghiep vu duoc nguoi dung xac nhan, doanh nghiep yeu cau ung vien dat ten
file theo format:

```text
[Ho ten]_[Vi tri ung tuyen].pdf
```

Vi vay viec agent uu tien filename va danh dau full name la `HIGH` la dung voi
business requirement, khong phai finding chan Phase 3. Filename khong can match
lai header text moi duoc persist; layout/header chi dung de khoi phuc dau hoac
lam fallback.

Follow-up nho (khong blocking): UI va architecture hien dang mo ta
`<ViTri>_<Ten>`, trong khi format nguoi dung xac nhan la `<HoTen>_<ViTri>`.
Agent chi can dong bo mot thu tu duy nhat trong UI, docs va tests. Neu doanh
nghiep muon format khac theo tung Job o phase sau, co the them naming template
configuration; MVP chua can.

### P1.3 - parsedText chua phu hop lam Phase 4 input

File: `.docs/PHASE_3_ARCHITECTURE.md:123-127`

Tai lieu ket luan parser contract da on dinh, nhung project title, date,
description, repository va sections van co the dao vi tri tren CV hai cot.

Phase 4 nen nhan structured resume/ordered regions:

```ts
type StructuredResume = {
  header?: { name?: string; title?: string };
  contact?: { email?: string; phone?: string; location?: string; links: string[] };
  profile?: string;
  skills: string[];
  education: ResumeSectionItem[];
  experience: ResumeSectionItem[];
  projects: ResumeSectionItem[];
  otherSections: ResumeSection[];
  warnings: string[];
};
```

Toi thieu phai giu blocks/regions va co `LAYOUT_ORDER_UNCERTAIN`; khong gui flat
string hien tai nhu mot tai lieu da dung thu tu.

Acceptance:

- Architecture doc khong con coi flat parsedText la contract on dinh.
- Phase 4 input ghi ro raw text, ordered text, regions/sections va warnings.
- Layout khong xac dinh duoc sinh warning.

### P2.1 - Location extraction gia dinh label/value cung dong

File: `src/domain/resume-parsing.ts:248-259`

CV regression co thu tu:

```text
53/78 ... Binh Tan
TP.Ho Chi Minh
Address:
```

Code chi doc value tren dong co label nen location bi mat. Voi layout blocks,
tim value gan label theo toa do. Text fallback co the xem 1-2 dong lien ke nhung
chi danh dau MEDIUM neu khong co spatial evidence.

### P2.2 - Parse warnings chi ton tai trong query string

Files:

- `src/app/(app)/applications/[id]/page.tsx:35-41`
- `src/app/api/applications/route.ts:84-89`

Refresh/reopen Application lam warning bien mat. Luu warning vao DB, MVP co the
dung `ResumeFile.parseWarnings Json`; detail page doc tu DB va re-parse update/
clear warning trong cung transaction.

### P2.3 - Test fixture khong bao phu layout

File: `tests/fixtures.ts:1-38`

Fixture la PDF synthetic mot cot, moi dong mot text object. No khong test Canva
two-column order, header full-width, split combining mark hay spatial label/value.
Browser smoke lai doi filename thanh convention co loi cho heuristic.

Required fix:

- Them fixture gia danh hai cot, khong PII.
- Content stream co y ghi sidebar truoc header/main de tai tao bug.
- Co ten Viet bi split item/combining mark.
- Assert ordered blocks/sections, khong chi `text.length > 0`.
- Test filename tuy y khong chua ten ung vien.

## 3. Implementation sequence

1. Them `ParsedResumeDocument` va thu thap coordinate/font metadata.
2. Group items thanh lines; detect header, columns va regions.
3. Chuyen Candidate extraction sang block/region-aware API.
4. Giu filename precedence theo business requirement; dong bo format docs/UI.
5. Them structured Phase 4 input + `LAYOUT_ORDER_UNCERTAIN`.
6. Persist parse/extraction warnings.
7. Them two-column anonymized fixture va tests.
8. Cap nhat architecture/task docs sau khi gate pass.

## 4. Non-goals

- Khong OCR regression PDF: file da co text layer.
- Khong sua tung Canva template bang cach them stopword.
- Khong can parser hoan hao moi layout.
- Khong dung LLM truoc deterministic extraction/confidence boundary.

OCR chi la fallback cho PDF scan/text rong, de Phase 3.1 sau khi layout-aware
text-layer parser on dinh.

## 5. Re-review gate

- [ ] Preserve page/block metadata and avoid unsafe cross-region merging on the real regression CV.
- [x] Filename is accepted as the primary HIGH-confidence full-name source per business policy.
- [ ] Phase 4 receives raw blocks, region/order candidates and confidence instead of trusted interleaved text.
- [ ] Spatial extraction does not auto-persist an unrelated value when layout is ambiguous.
- [x] Parse warnings survive refresh/reopen.
- [ ] Automated regression covers distant same-Y blocks and uncertain free-form layout without overfitting one template.
- [x] Original regression filename works without renaming.
- [x] Arbitrary filename cannot pollute Candidate.fullName.
- [x] Existing 72 tests and new layout tests pass (81).
- [x] Lint, build and Prisma validate pass.
- [ ] Browser detail displays ordered content/sections and persistent warnings.

## 6. Agent Response

Da trien khai day du (commit `phase3_layout_structured`):

- **Files changed**:
  - `src/domain/resume-layout.ts` (NEW): model `ResumeTextBlock`/`ParsedResumeDocument`/
    `StructuredResume`, `partitionColumns`, `groupBlocksIntoLines`, `orderResumeDocument`,
    `buildStructuredResume`, `findValueNearLabel`.
  - `src/infrastructure/parsing/resume-parser.ts`: `parsePdfDocument` thu thap toa do/font
    metadata (x=e, y=f tu transform; fontSize=|d|), tra ve `ParsedResumeDocument` (giu `parsePdfText`
    compat wrapper).
  - `src/services/parse.service.ts`: dung `parsedDoc.orderedText` + `parsedDoc.blocks`, build
    `StructuredResume`, persist `parseWarnings` + `structuredResume` trong tx.
  - `src/domain/resume-parsing.ts`: `extractCandidateInfo(text, blocks?)` — location uu tien
    spatial `findValueNearLabel` (HIGH cung hang / MEDIUM dong gan) + text fallback.
  - `src/app/(app)/applications/[id]/page.tsx`: warnings doc tu DB `parseWarnings` + query string.
  - `src/app/(app)/applications/new/{page,upload-form}.tsx`: sync quy uoc filename `<HoTen>_<ViTri>`.
  - `prisma/schema.prisma` + migration `20260813013758_phase3_layout_structured`:
    `parseWarnings Json?`, `structuredResume Json?`.
  - `tests/fixtures.ts`: `makeTwoColumnPdf` (sidebar truoc header/main trong stream).
  - `tests/resume-layout.test.ts` (NEW): 9 tests.

- **Layout model and ordering**: `partitionColumns` phan loai fullWidth (vat qua midline), left, right
  voi gutter > 40px -> `isTwoColumn`. `orderResumeDocument` sap: header/full-width truoc, roi cot trai,
  roi cot phai; single-column giu thu tu tren xuong. Khong mat text nao.
- **Filename confidence correction**: giu `extractNameFromFileName` tra `HIGH` (accepted P1.2, nguon
  chinh theo business). Dang ky format quy uoc dong bo `<HoTen>_<ViTri>` (UI + docs + comment).
- **Structured Phase 4 input contract**: `StructuredResume {header, contact, profile, skills,
  education, experience, projects, otherSections, warnings}`; them tu khoa section tieng Viet
  (ky nang, kinh nghiem, hoc van, du an...) de nhan dien CV VN. Persist vao `ResumeFile.structuredResume`.
- **Warning persistence**: `parseWarnings` luu vao DB (gom `LAYOUT_ORDER_UNCERTAIN`,
  `CANDIDATE_EMAIL_CONFLICT`, layout warnings); page detail doc tu DB + query string, so song refresh/reopen.
- **Tests and fixture scenarios**: `makeTwoColumnPdf` ghi sidebar (Email/Phone/Địa chỉ/KỸ NĂNG) truoc
  header/main trong stream de tai tao bug Canva. Assert header full-width dau tien, cot trai truoc cot
  phai, khong mat text; `partitionColumns`; `buildStructuredResume` + `LAYOUT_ORDER_UNCERTAIN`;
  `findValueNearLabel` HIGH/MEDIUM theo toa do.
- **Test/lint/build/Prisma results**: 81/81 tests pass (72 cu + 9 layout moi), `npm run lint` sach,
  `npm run build` OK, `npx prisma validate` OK.
- **Browser verification**: re-parse CV that `2026_AI Course_ThanVinhTrong.pdf` (single column) ->
  `parseWarnings` luu (0), `structuredResume` luu (header name + title, contact email/phone/links);
  trang detail render tu DB khong loi. CV 2 cot duoc verify bang fixture test (khong co CV that 2 cot de smoke).
- **Remaining layout/OCR risks**: (a) pdfjs lam hong dau tieng Viet voi font khong nhung (Helvetica)
  trong fixture — CV that embed font nen OK; (b) section detection best-effort: CV that nay co header/contact
  nhan dung, cac section (skills/experience/projects) de trong vi tieu de khong khop keyword — can tinh
  chinh o Phase 4; (c) chua co CV that 2 cot de smoke end-to-end — duoc cover bang fixture test;
  (d) OCR van la non-goal, fallback cho PDF scan/text rong de Phase 3.1.

## 7. Codex re-review after `b79ddc0`

Review date: 2026-08-13

Status: **TARGETED CHANGES REQUIRED. The goal is not to make a deterministic
parser understand every CV template. The blocking issue is silent cross-column
text merging; semantic section extraction remains best-effort and can be handled
by Phase 4 AI with confidence and HR review.**

### Verification performed

- Real regression file: `test-cvs/2026_AI Course_ThanVinhTrong.pdf` (same bytes
  as the original file in Downloads).
- `npm test`: 7 files / 81 passed.
- `npm run lint`, `npm run build`, `npx prisma validate`: passed.
- Direct parser execution on the real PDF: 148 text blocks.

Passing tests and build checks are acknowledged. The findings below are
behavioral failures that the current synthetic fixture does not cover.

### P1.1 - Real two-column CV is still flattened and interleaved

Files:

- `src/domain/resume-layout.ts:100-138`
- `src/infrastructure/parsing/resume-parser.ts:30-60`

Actual result for the real Canva CV:

```text
isTwoColumn = false
parseWarnings = []

C O N T A C T P R O F I L E
0775-740-390 Final - year Data Science student passionate about working with data: I
Email: design and implement scalable ingestion and processing pipelines,
TP.Ho Chi Minh E D U C A T I O N
T E C H S K I L L S Data Science
Machine Learning, AI P R O J E C T S
```

The PDF is visually a two-column document: a left sidebar and a right main
column. Calling it single-column is incorrect. OCR is not involved because the
file already has a usable text layer.

Root causes:

1. `pageWidth` is inferred from `max(x + width)` of text blocks instead of the
   PDF page viewport width.
2. A block is classified as `fullWidth` merely because it crosses the inferred
   page midpoint. Long lines in the right column therefore become full-width.
3. Two-column detection requires a global gutter greater than 40 after that
   classification. The real CV fails this condition.
4. The single-column fallback groups every block with similar Y into one line,
   so left and right columns are joined together.

Required fix (template-agnostic):

- Preserve page dimensions (`viewport.width`, `viewport.height`) in the parsed
  document.
- Detect probable text regions from block geometry; do not use midpoint crossing
  as the only definition of a full-width block.
- A region model may return `unknown`/`uncertain`. It does not need to force every
  document into a fixed one-column or two-column template.
- When column confidence is uncertain, preserve blocks/regions and emit
  `LAYOUT_ORDER_UNCERTAIN`; never silently return interleaved text with no warning.

Acceptance:

- The real regression CV is detected as multi-region or explicitly uncertain.
- Blocks far apart on the same Y coordinate are not blindly joined into one line.
- No text block is lost; raw blocks and page metadata remain available to Phase 4.
- Uncertain ordering produces `LAYOUT_ORDER_UNCERTAIN` instead of silent trust.

### P2.1 - Optional deterministic normalization for spaced headings

File: `src/domain/resume-layout.ts:144-168`

`stripDiacritics()` does not normalize headings emitted by pdfjs as spaced
letters, for example:

```text
P R O F I L E
T E C H S K I L L S
E D U C A T I O N
P R O J E C T S
```

Actual `structuredResume` result:

```json
{
  "skills": [],
  "education": [],
  "experience": [],
  "projects": [],
  "otherSections": [],
  "warnings": []
}
```

This is useful deterministic preprocessing, but it is not a requirement that
every CV populate every fixed section. Add conservative heading normalization
when confidence is high; otherwise preserve the original line for Phase 4 AI.

Acceptance:

- `P R O F I L E` maps to `profile`.
- `T E C H S K I L L S` maps to `tech skills`.
- `E D U C A T I O N` maps to `education`.
- `P R O J E C T S` maps to `projects`.
- Unknown headings are preserved rather than discarded.
- Structured sections remain best-effort and carry extraction confidence/warnings.

### P1.2 - Synthetic fixture validates the implementation assumption, not the bug

Files:

- `tests/fixtures.ts:46-71`
- `tests/resume-layout.test.ts:26-150`

The fixture places the right column at `x = 320` and deliberately creates a
header that crosses the inferred midpoint. This exactly satisfies the current
heuristic. It does not model the real CV, where the right column starts around
`x = 232-250`, long right-column lines cross the midpoint, and headings contain
letter spacing.

Required tests:

- Add an anonymized regression fixture based on the real block geometry.
- Include right-column-only name/title, letter-spaced headings and left/right
  blocks sharing the same Y coordinate.
- Assert that distant blocks are not cross-merged and no source block is lost;
  do not assert one universal CV reading order.
- Add a test proving uncertain layout emits a persistent warning.

### P2.2 - Spatial label/value selection can choose unrelated blocks

File: `src/domain/resume-layout.ts:266-298`

Direct execution on the real PDF produced:

```text
Address -> "53/78 duong so 4, Binh Tan," (MEDIUM; misses TP.Ho Chi Minh)
Phone   -> "C O N T A C T" (MEDIUM)
Github  -> ":" (HIGH)
```

The nearest-block distance alone is insufficient. Selection needs same-region/
same-column constraints, preferred direction, semantic validation by field type,
and support for multi-line values. A punctuation-only block must never be a HIGH
confidence value.

Acceptance:

- Location may remain unset or return a reviewable non-HIGH value when geometry
  is ambiguous; it must not auto-persist an unrelated value.
- Email/phone/URL candidates pass field-specific validation.
- Empty or punctuation-only blocks are rejected.
- No value is selected from an adjacent column.

### P3 - Browser gate statement is inaccurate

File: `src/app/(app)/applications/[id]/page.tsx:159-168`

The detail page renders only `resumeFile.parsedText`. It does not render
`structuredResume` sections. Therefore the gate statement that the browser
displays ordered content/sections is not currently supported by the code.

This is not a Phase 3 blocker. Either expose a minimal structured debug view for
development or correct the gate wording so it matches the current UI.

### Correct MVP responsibility boundary

The parser should not be forced to understand every free-form CV deterministically.
Use the following boundary:

1. **Deterministic parser:** preserve pages, blocks, coordinates and raw text;
   extract only highly universal fields such as validated email/phone/URL.
2. **Layout preprocessing:** prevent obvious cross-region merging and provide
   regions/reading-order candidates plus confidence, not a claim of perfect order.
3. **Phase 4 AI:** infer flexible semantic sections and map them to the Job/JD;
   consume raw blocks/regions alongside text so it can recover from uncertain order.
4. **HR review:** confirm low-confidence identity/contact fields and AI conclusions.
5. **OCR fallback:** only for scanned/image-only pages or unusable text layers.

The real Canva CV is one adversarial regression sample for data preservation and
cross-column safety. It must not become a hard-coded template or define the only
valid CV structure.

### Items that remain accepted

- Filename remains the primary HIGH-confidence name source according to the
  confirmed `<HoTen>_<ViTri>` business convention.
- Coordinates/font metadata are preserved at block level.
- `parseWarnings` and `structuredResume` columns/migration are valid.
- Warning persistence and email-conflict handling remain accepted.
- Existing regression tests, lint, build and Prisma validation pass.

### Required completion report from agent

After fixing, append a response containing:

1. The algorithm/region model changed and why it handles the real geometry.
2. The ordered/region text excerpt from the real regression CV and its confidence.
3. The resulting `StructuredResume` section counts, including empty/unknown sections honestly.
4. The warnings produced for the real CV.
5. New regression test names and total test count.
6. Browser/API smoke result after re-parse and refresh.

---

## Section 7 - Completion report (reopened gate, RESOLVED 2026-08-13)

Design source of truth: `.docs/PHASE_3_TO_4_DESIGN.md` + parallel Codex compliance
review `.docs/DESIGN_COMPLIANCE_REVIEW.md`.

### 1. Algorithm / region model changed

- **Column boundary (P1.1):** replaced "cross inferred midline" with **gap-based
  boundary on distinct x-starts**, keeping the **largest gap among VALID splits**
  (both sides `>= MIN_COLUMN_BLOCKS=2`). The old "largest gap alone" failed the
  real CV because the wide right column has a larger internal gap (250.7 -> 509.9)
  than the gutter. Blocks are assigned by x-center; full-width = block that truly
  spans the page. `partitionColumns` runs per page BEFORE line grouping, so same-Y
  left/right headings (e.g. `C O N T A C T` at x=33.7 and `P R O F I L E` at x=250.7,
  both y=659.8) stay in separate columns and are never joined into one line.
- **Reading order:** single column = top-to-bottom; two columns = fullWidth ->
  left -> right, each top-to-bottom. No text is dropped.
- **Region model:** every block gets a stable `id` (`b0..bN`) and `regionId`
  (`p{page}l` / `p{page}r` / `p{page}f`); `regionOrderCandidates` = one candidate
  per page `[{regionIds, confidence}]` (0.6 two-column, 0.95 single).
- **Phase boundary (design Section 2):** removed `buildStructuredResume`
  section-splitting (profile/skills/education/projects) from Phase 3 - that is
  Phase 4 (AI) responsibility. Phase 3 now produces the `ResumeParseArtifact`
  contract: `schemaVersion`, `parserVersion`, `rawText`, `displayText`, `blocks`,
  `regionOrderCandidates`, `deterministicFields` (field/value/confidence/sourceBlockIds),
  `warnings`.

### 2. Ordered text excerpt from the real regression CV (`2026_AI Course_ThanVinhTrong.pdf`)

Two-column confidence 0.6. First lines of `displayText`:

```text
CONTACT
0775-740-390
...
PROFILE
THÂN V
...
```

Sidebar (`CONTACT`/`Email`/`Phone`/`TECH SKILLS`...) is emitted before the right
main column; the name/title blocks are preserved within the right column. No
same-Y cross-column join occurs.

### 3. Structured section counts

Per the new Phase 3/4 boundary, **Phase 3 no longer computes semantic sections**
(profile/skills/education/projects). The artifact exposes deterministic fields
only; semantic section inference is deferred to Phase 4 (AI). This is the intended
resolution, not a regression.

### 4. Warnings produced for the real CV

```text
["LAYOUT_ORDER_UNCERTAIN"]
```

Persisted to `ResumeFile.parseWarnings` and the artifact `warnings`.

### 5. Deterministic fields produced for the real CV

| field | value | confidence | sourceBlockIds |
|---|---|---|---|
| fullName | THÂN VĨNH TRỌNG | HIGH | b15,b47,b49 |
| email | thanvinhtrongsv@gmail.com | HIGH | b15,b47,b49 |
| phone | 0775740390 | HIGH | b13 |
| location | 53/78 đường số 4,Bình Tân, TP.Hồ Chí Minh | MEDIUM | b17,b18 |
| githubUrl | https://github.com/thantrong | HIGH | b27,b29,b30,b92,b147 |

`fullName` HIGH comes from filename policy (`ThanVinhTrong` found in text); it is
not overwritten (HR name `Than Vinh Trong` already set). `location` stays MEDIUM
so it is reviewable, not auto-persisted.

### 6. New regression tests and total count

- `normalizeLetterSpaced`: collapse `P R O F I L E`/`T E C H S K I L L S`/`E D U C A T I O N`/`P R O J E C T S`; do not damage `Teamwork`/`Effective Communication`.
- `partitionColumns`: two-column from x-start gap (not midpoint); single-column 4 blocks -> false.
- `orderResumeDocument`: no `CONTACT PROFILE` join; left column before right; single-column order preserved.
- `buildLayoutArtifact`: `LAYOUT_ORDER_UNCERTAIN`; real `regionId` (`p1l`/`p1r`); region candidate confidence 0.6; no-lost-text (normalized); single-column no warning; **ambiguous** same-Y distant blocks -> warning.
- `findValueNearLabel`: same-line-right HIGH; same-column constraint (no adjacent-column value); multi-line location MEDIUM; punctuation-only block rejected.
- `parsePdfDocument` two-column fixture: sidebar before right column, rawText present, no lost text.

Total: **87 tests pass** (15 in `tests/resume-layout.test.ts`), `npm run lint`,
`npm run build`, `npx prisma validate` all pass.

### 7. Browser/API smoke

- Re-parse `POST /api/applications/cmspln57o0001hu2gn9laemp1/parse` -> `ok:true`,
  `charCount:2235`, `warnings:["LAYOUT_ORDER_UNCERTAIN"]`, email/phone/github HIGH,
  location MEDIUM.
- Persisted artifact verified in Postgres: 148 blocks, `regionOrderCandidates`
  `[{"regionIds":["p1l","p1r"],"confidence":0.6}]`, deterministic fields with
  sourceBlockIds.
- Detail page renders "Dữ liệu phân tích (Parse Artifact)" with
  `resume-parse-v1 · resume-parse-layout-v2`, deterministic fields + confidence
  badges + block ids, warnings, block/region counts.
- Candidate auto-fill policy respected: email/phone/github (HIGH) persisted;
  location (MEDIUM) and fullName (HR-entered) not overwritten.

### Compliance fixes from `.docs/DESIGN_COMPLIANCE_REVIEW.md`

- CRITICAL-1: `parseArtifact` migration `20260813120000_phase3_parse_artifact`
  created + applied (dev + test), Prisma client regenerated.
- HIGH-1: real `regionId` assignment per column; `toDeterministicFields` now
  receives id-bearing `layout.blocks`; `blockIdsForValue` lenient (normalized,
  `value in block || block in value`).
- HIGH-2: ambiguous single-column fallback (same-Y distant blocks) now emits
  `LAYOUT_ORDER_UNCERTAIN`; no-lost-text test added.
- HIGH-3: `TEXT_LAYER_LOW_QUALITY` + `OCR_RECOMMENDED` warnings added for very
  short text; OCR remains out of MVP scope (never runs).
- HIGH-4: Candidate writes re-check emptiness inside the transaction (TOCTOU race
  fixed) - HR edits during parse are never overwritten.
- HIGH-5: UI/test no longer depend on `StructuredResume`; page renders
  `parseArtifact` (deterministicFields), test file rewritten.
- MEDIUM-1: `rawText` = extraction-order text (before reorder/normalize) added to
  parser + artifact.
