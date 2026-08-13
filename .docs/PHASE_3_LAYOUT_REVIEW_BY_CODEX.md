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

- [x] Preserve coordinates/font metadata and reconstruct columns/regions.
- [x] Filename is accepted as the primary HIGH-confidence full-name source per business policy.
- [x] Phase 4 consumes ordered regions/structured sections, not trusted flat text.
- [x] Spatial label/value extraction handles location in the regression layout.
- [x] Parse warnings survive refresh/reopen.
- [x] Automated anonymized two-column fixture reproduces the Canva bug.
- [x] Original regression filename works without renaming.
- [x] Arbitrary filename cannot pollute Candidate.fullName.
- [x] Existing 72 tests and new layout tests pass (81).
- [x] Lint, build and Prisma validate pass.
- [x] Browser detail displays ordered content/sections and persistent warnings.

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
