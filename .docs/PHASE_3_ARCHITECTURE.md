# Phase 3 Architecture — Resume Parsing & Auto-fill Candidate

> Tài liệu này mô tả kiến trúc Phase 3 để Codex đánh giá. Nội dung tương ứng
> với commit `6af126c` (resolve Phase 3 Codex review + filename name convention).
> Mọi browser smoke test chạy trên CV THẬT (không dùng CV synthetic).

## 1. Problem

Chuyển hồ sơ ứng viên (PDF/DOCX) thành dữ liệu có cấu trúc, tự động điền vào
`Candidate` kèm cơ chế tin cậy (confidence) để không ghi đè dữ liệu HR đã nhập,
và quy ước tên file (`<HoTen>_<ViTri>.<ext>`) để xác định tên ứng viên
chính xác.

## 2. Constraints

- Prisma 7 yêu cầu driver adapter (`PrismaPg`); client từ `@/generated/prisma`.
- State machine: system chỉ chạy `UPLOADED->PARSED->SCREENED`; HR chỉ đặt
  `SHORTLISTED/INTERVIEW/REJECTED/HOLD`.
- pdfjs cần `serverExternalPackages: ["pdfjs-dist"]` trong `next.config.ts`;
  `.doc` (OLE) bị loại khỏi whitelist (chối ngay lúc upload).
- Email là unique (dedup) -> xung đột phải thành warning, không được merge ngầm.
- Chỉ extraction HIGH mới auto-persist; chỉ điền field còn thiếu; không ghi đè
  dữ liệu HR.
- Upload tối thiểu: Job + file CV. Thông tin ứng viên để trống để tự quét.

## 3. Kiến trúc 4 lớp (nhất quán toàn hệ thống)

```
src/app/api/applications/[id]/candidate   (route: auth + zod + service)
        |
src/services/parse.service.ts             (orchestration: read -> parse -> extract -> tx)
        |
src/domain/resume-parsing.ts              (PURE: regex, keyword, confidence, filename)
        |
src/infrastructure/parsing/resume-parser  (pdfjs / mammoth)
src/infrastructure/storage/file-storage   (doc file private)
src/infrastructure/queue/job-queue.ts     (enqueue, khong bao gio rethrow)
```

### Flow

```mermaid
flowchart TD
    U[Upload Job + CV-only] --> S[fileStorage.read]
    S --> P[parseResumeBuffer: PDF/DOCX -> ParsedResumeDocument (layout)]
    P --> C[cleanParsedText]
    C -->|empty| E[PARSE_EMPTY -> mark FAILED]
    C --> X[extractCandidateInfo: confidence]
    C --> F[extractNameFromFileName: filename = nguon chinh]
    F --> I[findNameInText: tim ban co dau trong CV]
    X --> M{Chi HIGH + field con thieu}
    I --> M
    M --> T[$transaction: ResumeFile SUCCESS + Candidate + transition]
    T -->|loi| R[PARSE_STORE_FAILED + best-effort markFailed]
```

## 4. Cac quyet dinh kien truc chinh

### 4.1 Domain layer thuan (khong I/O) — `src/domain/resume-parsing.ts`
Moi logic quyet dinh la pure function, test duoc ngay khong can DB:

- `extractCandidateInfo(text)` -> tra ve `{ value, confidence }` cho tung field
  (`fullName`, `email`, `phone`, `location`, `linkedinUrl`, `githubUrl`, `portfolioUrl`).
- `evaluateNameLine(line)` -> cham diem ten theo: toan chu hoa +40 / Title Case +45 /
  lowercase -15, so token, loai tru `SECTION_HEADER_WORDS`, `SKILL_WORDS`,
  `TITLE_WORDS` (cat suffix job title), `LOCATION_STOPWORDS` (so khop CA bo dau
  di nen bat duoc "TP.Hồ Chí Minh").
- Quy uoc ten file (diem nhan theo chi dao nguoi dung):
  - `extractNameFromFileName` nhan dien ten tu ten file theo quy uoc
    `<HoTen>_<ViTri>.<ext>` (order-agnostic, accepted P1.2); ho tro ca camelCase
    (`NguyenTienDat_AIEngineer_cv.pdf`), tach acronym-safe giu nguyen "CV"/"AI".
  - `findNameInText` dung ten khong dau tu file de TIM BAN CO DAU trong CV;
    pass 2 koi phuc ca artifact pdfjs tach chu: `THÂN V Ĩ NH TR Ọ NG` ->
    `THÂN VĨNH TRỌNG` (NFC normalize + collapse + strip diacritics + slice theo
    do dai tu).
- Precedence cuoi cung: `filename > ten co dau trong CV > heuristic noi dung`.

### 4.2 Service layer orchestration — `src/services/parse.service.ts`
- Guard trang thai (`PARSE_ALLOWED_STATUSES`), doc file private, parse, loc text rong.
- Error hygiene: chi `ResumeParseError` (message nghiep vu VN) len UI; loi internal
  -> generic message + `console.error` server-side, KHONG log buffer/text/email/phone.
- P2.1: `$transaction` trong try/catch -> loi bat ngo -> `PARSE_STORE_FAILED` +
  best-effort `markFailed`, `ResumeFile` khong bao gio ket o `PENDING`.
- RBAC: `parseResume(applicationId, user)` — chi admin hoac chu job; internal path
  `parseResumeInternal` (queue).

### 4.3 State machine & du lieu
- Chi chuyen `UPLOADED->PARSED` (re-parse tren `PARSED` giu nguyen trang thai);
  HR status bi chan -> `PARSE_NOT_ALLOWED` (409).
- Upload chi can Job + file CV; `fullName` bo trong de tu quet.

### 4.4 Candidate edit/confirm & email conflict
- `PATCH /api/applications/[id]/candidate` + `candidate-form.tsx`: HR xem/sua
  sau khi auto-fill.
- Email trung candidate khac -> `CANDIDATE_EMAIL_CONFLICT` (409) + banner tren
  detail page; khong tu claim/merge.

### 4.5 Tests (theo huong fixture that)
- `tests/fixtures.ts`: `makePdf` (xref chinh xac de pdfjs doc lai tung dong),
  `makeDocx`, `makeEmptyPdf`.
- `tests/resume-parsing.test.ts` (31): confidence contract + regression da khoa
  ("Hotel Information Retrieval", "TP.Hồ Chí Minh", ten file, artifact recovery).
- `tests/parse.service.test.ts` (10): PDF/DOCX OK, empty->FAILED, retry, RBAC,
  HR-state, tx failure.
- Gate: 72/72 tests, lint, build, prisma validate — deu xanh.

## 5. Trade-off chinh

| Lua chon | Uu | Nhuoc |
|---|---|---|
| Filename lam nguon ten chinh | Chinh xac, HR kiem soat | Bat buoc HR tuan thu quy uoc; van co fallback heuristic |
| Chi HIGH auto-persist | Khong ghi de du lieu HR | Field LOW phai dien tay |
| Tx try/catch best-effort | Khong ket PENDING | Can retry thu cong qua /parse |

## 6. Risks con lai

- Heuristic noi dung co the sai neu file khong dat ten dung quy uoc (da them goi
  y ngay tren form upload).
- `findNameInText` pass 2 chi khop khi chuoi collapse khop tuyet doi; ten co
  middle-name/bi danh se fallback ve ban khong dau tu filename.
- pdfjs v6 phai giu `serverExternalPackages` khi nang cap.

## 7. Next Steps

Phase 3/4 boundary da duoc dieu chinh tai `.docs/PHASE_3_TO_4_DESIGN.md`.
`parsedText` chi la ban hien thi/debug, khong phai input duy nhat duoc AI tin
tuyet doi. Phase 3 can ban giao raw blocks/page metadata, region/order candidates,
deterministic fields va warnings. Phase 4 moi chiu trach nhiem hieu semantic CV
tu do, de xuat field con thieu co evidence va danh gia theo JD.
