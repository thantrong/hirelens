# Phase 3 Functional Review by Codex

Review date: 2026-08-12
Commit reviewed: `5727a8d`
Status: **CHANGES REQUIRED before Phase 4**

## 1. Review summary

Phase 3 da co luong chinh hoat dong:

- PDF/DOCX duoc parse thanh text.
- Text duoc luu vao `ResumeFile.parsedText`.
- `ResumeFile.parseStatus` va `Application.status` duoc cap nhat.
- Retry parse co auth va ownership scope.
- `.doc` cu da bi loai khoi frontend/backend.
- Application detail hien parse status, parsed text va loi than thien.
- `41/41` tests, lint, build va Prisma validate pass tai thoi diem review.
- Browser smoke test xac nhan dashboard/detail hien dung hai CV that trong DB.

Tuy nhien Phase 3 chua dat gate. Chat luong trich thong tin Candidate chua du tin
cay va test suite khong bao phu cac workflow ma TASKS dang khai bao da kiem tra.

## 2. Findings

### P1.1 - Full name extraction ghi nhan job title/skill thanh ten nguoi

Files:

- `src/domain/resume-parsing.ts:67`
- `src/services/parse.service.ts:93`

`extractCandidateInfo()` chon dong dau tien co 2+ token va ky tu hop le. Quy tac
nay qua rong. Ket qua kiem tra tren 7 CV that:

| CV | Full name parser tra ve | Danh gia |
|---|---|---|
| NguyenTienDat_AIEngineer | `Nguyen Tien Dat` | Dung |
| AI Course ThanVinhTrong | `Effective Communication` | Sai - skill |
| Backend Intern | `Backend Developer Intern` | Sai - job title |
| Business Analyst Intern | `Business Analyst Intern` | Sai - job title |
| Tester Intern | `Tester Intern` | Sai - job title |
| Tran Hai Phi Yen | `TRAN HAI PHI YEN AI Intern` | Bi dinh job title |
| Hoang Nguyen Tan Phat | empty text | PDF scan, dung pham vi khong OCR |

Khi Candidate dang la `Unknown Candidate`, gia tri sai nay se duoc persist va lam
ban du lieu nghiep vu.

#### Required fix

- Khong persist `fullName` neu confidence thap.
- Loai cac dong co tu khoa job title/section/skill pho bien: `intern`,
  `developer`, `engineer`, `analyst`, `tester`, `summary`, `skills`, `contact`,
  `education`, `experience`, v.v.
- Tach suffix job title khoi dong ten neu layout ghep ten + chuc danh.
- Uu tien ten gan email/phone/header, uppercase/title case va 2-5 token.
- Neu khong chac chan, giu `Unknown Candidate` va de HR xac nhan.
- Them regression cases tu cac ket qua sai o tren.

#### Acceptance criteria

- Khong CV nao trong bo fixture bi dien skill/job title vao `fullName`.
- CV khong xac dinh duoc ten van parse `SUCCESS`; `fullName` khong bi cap nhat.
- Du lieu fullName HR da nhap khong bao gio bi ghi de.

### P1.2 - Test suite khong bao phu workflow Phase 3

File: `tests/resume-parsing.test.ts`

10 test moi chi kiem tra pure text helpers. Chua co automated tests cho parser
fixture, DB transaction, retry, RBAC va error states. Do do dong gate trong
`.docs/TASKS.md` dang overstate muc do kiem chung.

#### Required tests

- PDF fixture that parse ra text nhieu dong.
- DOCX fixture that parse thanh cong.
- PDF image-only/empty tra `PARSE_EMPTY` va `FAILED`.
- Success: ResumeFile `PENDING -> SUCCESS`, Application `UPLOADED -> PARSED`.
- Failure: ResumeFile `FAILED`, Application van `UPLOADED`.
- Retry `FAILED -> SUCCESS`.
- Khong ghi de Candidate fields do HR nhap.
- Email collision khong lam parse rollback.
- Recruiter khong parse Application cua recruiter khac; ADMIN duoc phep.
- Application o HR state bi tu choi parse.

Khong commit CV that chua PII vao repository. Tao fixture PDF/DOCX toi gian bang
du lieu gia danh hoac generate trong test.

### P1.3 - Them workflow tu quet CV va tu dong dien Candidate

Day la yeu cau nghiep vu bo sung cua Phase 3.

#### User story

> La HR, toi chi can chon Job va tai CV len. He thong tu quet CV, dien cac thong
> tin ung vien tim duoc va cho toi sua/xac nhan, de khong phai go lai tung CV.

#### Scope MVP

Tu dong trich va dien khi co the:

- `fullName` - chi khi confidence cao.
- `email`.
- `phone`.
- `location` - best-effort, co the de phase 3.1 neu heuristic chua an toan.
- `linkedinUrl`.
- `githubUrl`.
- `portfolioUrl`.

Khong dung LLM cho buoc nay. Phase 3 dung parser + deterministic extraction;
Phase 4 moi dung AI de danh gia CV theo JD.

#### Upload UX de xuat

Upload form hien tai bat buoc `fullName`, nen khong tao duoc trai nghiem tu dong
dien. Sua luong thanh:

1. HR chon Job va PDF/DOCX; cac field Candidate la tuy chon.
2. Backend tao Candidate tam voi `fullName = Unknown Candidate` neu de trong.
3. He thong parse CV ngay sau upload.
4. Field HR da nhap co uu tien cao nhat va khong bi ghi de.
5. Field parser tim duoc duoc dien vao Candidate theo confidence rule.
6. Redirect toi detail page, hien thong tin da dien va canh bao field can HR xac
   nhan/chinh sua.
7. Application chi sang `PARSED` khi text extraction thanh cong, khong phu thuoc
   viec co trich du du lieu lien he hay khong.

Khong can parse PDF trong browser. Server da co parser va private storage; giu
logic nghiep vu o server de khong lap code va khong dua raw CV qua nhieu noi.

#### Field precedence

```text
HR-entered value > previously confirmed Candidate value > high-confidence parser value > empty
```

Parser khong duoc ghi de field dang co gia tri. Can co endpoint/form edit
Candidate tren application detail de HR sua ket qua sai.

#### Email dedup conflict

Email la unique va dang duoc dung de dedup Candidate. Khi parser tim thay email
da thuoc Candidate khac:

- Khong update email vao Candidate tam.
- Khong tu merge/relink trong background.
- Luu/tra mot warning nhu `CANDIDATE_EMAIL_CONFLICT`.
- UI bao "Email nay da ton tai" va cho HR chon dung Candidate cu hoac giu ho so
  moi khong email.

MVP co the khong them bang moi. Neu can luu warning/provenance lau dai, co the
them JSON metadata vao ResumeFile o phase polish; khong mo rong schema truoc khi
co nhu cau UI ro rang.

#### Extraction rules

- Email: validate va normalize lowercase.
- Phone: normalize VN `+84`/`0`, bo separator; khong match chuoi so trong date.
- LinkedIn/GitHub/portfolio: chi nhan URL `http(s)` hop le; normalize hostname.
- Location: chi dien khi co nhan `Location`, `Address` hoac pattern ro rang.
- Full name: ap dung confidence rules tai P1.1; uncertainty -> khong dien.

#### API/result contract de xuat

```ts
type ExtractedField<T> = {
  value: T;
  confidence: "HIGH" | "MEDIUM" | "LOW";
};

type CandidateExtraction = {
  fullName?: ExtractedField<string>;
  email?: ExtractedField<string>;
  phone?: ExtractedField<string>;
  location?: ExtractedField<string>;
  linkedinUrl?: ExtractedField<string>;
  githubUrl?: ExtractedField<string>;
  portfolioUrl?: ExtractedField<string>;
  warnings: string[];
};
```

Chi `HIGH` confidence duoc auto-persist. `MEDIUM/LOW` chi hien de HR xac nhan.
Neu chua muon luu provenance trong DB, type nay van nen ton tai trong domain de
tach extraction khoi persistence policy.

#### Acceptance criteria

- HR co the upload chi voi Job + CV, khong bat buoc go ten.
- CV co email/phone hop le tu dien vao Candidate.
- Full name job title/skill khong duoc auto-persist.
- Field HR nhap truoc upload khong bi ghi de.
- Detail page cho HR sua va xac nhan thong tin Candidate.
- Email conflict co warning ro rang, khong gay 500 va khong merge ngam.
- PDF parse thanh cong nhung khong co contact van la `SUCCESS`.
- Co tests cho upload khong thong tin, extraction, precedence va conflict.

### P2.1 - Unexpected transaction error co the de ResumeFile o PENDING

Files:

- `src/services/parse.service.ts:107`
- `src/infrastructure/queue/job-queue.ts:19`

Neu transaction success path throw, queue chi log va swallow. Comment trong queue
noi ResumeFile se o `FAILED`, nhung implementation khong dam bao dieu do.

#### Required fix

- Catch orchestration/transaction error tai boundary phu hop.
- Best-effort mark ResumeFile `FAILED` voi message generic.
- Khong hien Prisma/internal message cho client.
- Them test forced transaction failure hoac mock persistence failure.

### P2.2 - Seed tao ResumeFile tro toi file khong ton tai

File: `prisma/seed.ts:129`

Hai `storageKey` `seed-demo/app1.pdf` va `seed-demo/app2.pdf` khong co file that.
Sau fresh seed, UI hien nut download nhung endpoint se fail.

#### Required fix

- Seed file fixture gia danh vao private storage va dung storageKey that; hoac
- Khong tao ResumeFile gia neu khong co binary file.

Khong commit CV PII. Fixture phai la tai lieu gia danh.

### P2.3 - README khong dong bo implementation

File: `README.md:53`

README van liet ke route `PATCH /api/applications/:id/status` da bi xoa va roadmap
van danh dau Phase 2 dang lam. Cap nhat API parse/retry va trang thai cac phase.

## 3. Required implementation order

1. Them fixture tests va workflow tests de khoa behavior hien tai.
2. Sua full-name extraction/confidence va them link extraction.
3. Cho phep upload khi Candidate fields trong; ap dung field precedence.
4. Them Candidate edit/confirm flow tren detail page.
5. Xu ly email conflict thanh warning nghiep vu.
6. Dam bao unexpected failure -> ResumeFile FAILED.
7. Sua seed va README.
8. Chay full gate va browser smoke test.

## 4. Phase 3 re-review gate

- [x] P1.1 Full-name extraction khong ghi job title/skill.
- [x] P1.2 Co parser fixture + service/RBAC/retry tests.
- [x] P1.3 Upload Job + CV tu dong dien Candidate co confidence/precedence.
- [x] P2.1 Unexpected parse/persistence failure duoc ghi FAILED.
- [x] P2.2 Seed resume download hoat dong hoac khong tao fake ResumeFile.
- [x] P2.3 README dong bo routes va roadmap.
- [x] `npm test` pass voi cac test Phase 3 moi.
- [x] `npm run lint` pass.
- [x] `npm run build` pass.
- [x] `npx prisma validate` pass.
- [x] Browser: upload chi Job + PDF/DOCX -> parsed -> auto-filled -> edit/confirm.
- [x] Browser: PDF scan, email conflict va retry failure hien message dung.

Phase 4 chi nen tiep tuc sau khi ba muc P1 duoc resolve. Phase 4 se phu thuoc
truc tiep vao `parsedText`, nen chat luong parser va data contract can on dinh
truoc khi dua JD + CV vao AI.

## 5. Agent Response

Hoan tat toan bo 6 findings cua Codex + 1 feature bo sung theo yeu cau nguoi
dung (quy uoc ten file de xac dinh ten ung vien). Tat ca browser smoke tests
chay tren CV THAT (khong dung CV synthetic).

- Commit/files changed:
  - `src/domain/resume-parsing.ts`: rewrite - confidence extraction (HIGH/MEDIUM/LOW),
    `extractCandidateInfo`, `evaluateNameLine` (title slicing, stopword, location
    diacritic-strip), `extractNameFromFileName` (quy uoc ten file + camelCase split
    acronym-safe), `findNameInText` (tim ten co dau; pass 2 khoi phuc ten tu artifact
    pdfjs tach chu "THÂN V Ĩ NH TR Ọ NG" -> "THÂN VĨNH TRỌNG").
  - `src/services/parse.service.ts`: filename-first precedence cho fullName, chi
    HIGH auto-persist, email conflict -> warning, tx try/catch -> PARSE_STORE_FAILED.
  - `src/services/candidate.service.ts`: `UpdateCandidateInputSchema` + update flow.
  - `src/app/api/applications/[id]/candidate/route.ts` (NEW): PATCH candidate.
  - `src/app/api/applications/route.ts` + `upload-form.tsx` + `new/page.tsx`:
    upload Job + CV-only, thong tin ung vien de trong de tu quet.
  - `src/app/(app)/applications/[id]/page.tsx` + `candidate-form.tsx` (NEW):
    xem/sua thong tin ung vien, warn banner email conflict.
  - `tests/fixtures.ts` (NEW) + `tests/parse.service.test.ts` (NEW) +
    `tests/resume-parsing.test.ts` (rewrite 31 tests) + `tests/helpers.ts`.
  - `prisma/seed.ts`: idempotent (users + jobs), khong tao fake ResumeFile.
  - `README.md` + `.docs/TASKS.md`: dong bo routes/roadmap/gate.

- P1.1 resolution and real-fixture results:
  - Loai bo viec ghi nhan job title/skill thanh ten: `TITLE_WORDS` mo rong,
    title slicing (`titleIdx < 1` -> null, can >= 2 name tokens), location
    stopwords match ca diacritics + bo dau cham ("TP.Hồ Chí Minh" bi loai).
  - Tren CV that: "Hotel Information Retrieval System" (project name) va
    "TP.Hồ Chí Minh" (dia chi) deu khong con bi nhan la ten. Ten dung duoc lay
    tu filename + khoi phuc co dau: `Frontend_Engineer_ThanVinhTrong.pdf`
    -> `THÂN VĨNH TRỌNG`.
  - Heuristic noi dung van con la fallback khi file khong dat ten theo quy uoc.

- P1.2 tests added:
  - `tests/fixtures.ts`: `makePdf` (xref chinh xac, pdfjs doc lai duoc tung dong),
    `makeEmptyPdf`, `makeDocx`.
  - `tests/resume-parsing.test.ts` (31): confidence contract, regression "Hotel
    Information Retrieval"/"TP.Hồ Chí Minh", title/domain/location/skill/email/
    phone/spaced-letters, filename convention, artifact recovery.
  - `tests/parse.service.test.ts` (10): PDF/DOCX OK, empty PDF -> PARSE_EMPTY+
    FAILED, retry FAILED->SUCCESS, khong ghi de HR field, email conflict warning,
    RBAC (other recruiter forbidden / admin ok), HR-state -> PARSE_NOT_ALLOWED,
    P2.1 tx failure -> PARSE_STORE_FAILED+FAILED, parseResumeInternal.

- P1.3 auto-fill workflow implemented:
  - Upload chi can Job + file CV; fullName/email/phone/location/linkedin/github/
    portfolio de trong -> `enqueueResumeParse` -> tu dong dien.
  - Precedence: filename (HIGH) -> findNameInText co dau -> heuristic noi dung.
  - Chi HIGH auto-persist; chi dien field con thieu; khong ghi de du lieu HR.
  - Email unique conflict -> warning `CANDIDATE_EMAIL_CONFLICT` (UI banner) +
    khong claim/merge; PATCH candidate de sua.

- P2 resolutions:
  - P2.1: `$transaction` trong try/catch -> loi unexpected -> best-effort
    `markFailed("Không thể lưu kết quả phân tích...")` + `PARSE_STORE_FAILED`;
    ResumeFile khong bao gio o PENDING. Test mock `$transaction` reject.
  - P2.2: `prisma/seed.ts` dung `user.upsert` (idempotent) + find-or-create jobs;
    khong tao ResumeFile/Candidate/Application fake.
  - P2.3: README xoa route status cu, them `POST /:id/parse` + `PATCH /:id/candidate`,
    roadmap cap nhat (Phase 0-3 done, Phase 4 next).

- Test/lint/build/Prisma results:
  - `npm test`: 6 files / **72 passed** (71 + artifact recovery test).
  - `npm run lint`: clean.
  - `npm run build`: OK (all routes).
  - `npx prisma validate`: schema valid.

- Browser scenarios verified:
  - Upload Job + CV-only (real PDF, filename `Frontend_Engineer_ThanVinhTrong.pdf`):
    status PARSED, fullName = **THÂN VĨNH TRỌNG** (tu filename, co dau), phone
    `0775740390` + GitHub `github.com/thantrong` auto-fill; email khong fill
    vi conflict + banner `CANDIDATE_EMAIL_CONFLICT` hien thi.
  - Truoc khi co filename convention, cung CV do bi nhan ten la "Hotel Information
    Retrieval" / "TP.Hồ Chí Minh" - da khoa la regression tests.

- Remaining risks:
  - Heuristic noi dung van co the sai neu file khong dat ten theo quy uoc (HR
    phai tuan thu convention). Khuyen nghi hien thi convention ngay tren form
    upload: `<ViTri>_<Ten_Khong_Dau>.<ext>` (vd `Than_Vinh_Trong_CV.pdf`,
    `Frontend_Engineer_ThanVinhTrong.pdf`, `NguyenTienDat_AIEngineer_cv.pdf`).
  - `findNameInText` pass 2 chi khop khi de-accented collapsed line trung tuyet
    doi voi ten; ten co them middle-name biem the / te-nickname se fallback ve
    dang khong dau tu filename.
  - pdfjs v6 can `serverExternalPackages: ["pdfjs-dist"]` - nho giu trong
    `next.config.ts` khi nang cap.

