# Phase 3 Implementation Guide - Resume Parsing

Ngay cap nhat: 2026-08-12

Tai lieu nay la huong dan trien khai va gate review cho Phase 3. Pham vi chi la
Resume Parsing; khong goi model AI, khong cham diem va khong tao `AiEvaluation`.

## 1. Muc tieu nghiep vu

Sau khi HR upload CV, he thong phai:

1. Kiem tra va luu file CV an toan.
2. Trich xuat text tu PDF hoac DOCX.
3. Luu text da chuan hoa vao `ResumeFile.parsedText`.
4. Cap nhat `ResumeFile.parseStatus` thanh `SUCCESS` hoac `FAILED`.
5. Khi parse thanh cong, chuyen `Application.status` tu `UPLOADED` sang `PARSED`.
6. Best-effort trich name/email/phone, nhung khong ghi de du lieu HR da nhap.
7. Cho phep HR retry khi parse that bai.

Ket qua Phase 3 la du lieu text sach de Phase 4 dung lam dau vao cho AI.

## 2. Pham vi MVP

### Bat buoc

- PDF co text layer.
- DOCX.
- Gioi han 10 MB.
- File nam trong private storage, khong nam trong `public/`.
- Hien parse status, parse error than thien va parsed text tren application detail.
- Retry parse co RBAC.
- Test parser, service, state transition va error path.

### Khong lam trong Phase 3

- File `.doc` OLE cu.
- OCR cho PDF scan/anh.
- AI summary, score, recommendation.
- BullMQ/Redis worker that.
- Search engine/vector database.
- Tu dong merge hai Candidate trung nhau.

Neu khong ho tro `.doc`, phai bo `.doc` khoi ca backend whitelist, input `accept`,
validation message va tai lieu. Khong duoc nhan file roi moi bao parse that bai.

## 3. Dau vao va dau ra

### Dau vao

- `applicationId`.
- `ResumeFile.storageKey`.
- `ResumeFile.fileType`.
- Binary file doc tu `FileStorage`.
- Candidate hien tai cua Application.

### Dau ra thanh cong

- `ResumeFile.parsedText`: text da normalize, toi da 200,000 ky tu.
- `ResumeFile.parseStatus = SUCCESS`.
- `ResumeFile.parseError = null`.
- `Application.status = PARSED` neu status cu la `UPLOADED`.
- Candidate chi duoc dien cac field dang thieu/placeholder.

### Dau ra that bai

- `ResumeFile.parseStatus = FAILED`.
- `ResumeFile.parseError`: thong diep nghiep vu an toan cho HR.
- `Application.status` khong thay doi.
- Khong de lai mot phan du lieu `SUCCESS` neu transaction that bai.

## 4. Luong xu ly de xuat

```mermaid
sequenceDiagram
    participant HR
    participant API
    participant AppService
    participant Storage
    participant Parser
    participant DB

    HR->>API: Upload PDF/DOCX
    API->>API: Check size + MIME truoc khi buffer
    API->>AppService: createApplicationWithResume
    AppService->>Storage: Save private file
    AppService->>DB: Tx Candidate + Application + ResumeFile(PENDING)
    API->>AppService: enqueueResumeParse(applicationId)
    AppService->>Storage: Read file
    AppService->>Parser: parseResumeBuffer(buffer, type)
    Parser-->>AppService: Raw text
    AppService->>AppService: Normalize + extract contact
    AppService->>DB: Tx ResumeFile(SUCCESS) + Candidate + Application(PARSED)
    API-->>HR: Application created
```

MVP duoc phep chay inline theo ADR hien tai. Tuy nhien route chi goi
`enqueueResumeParse(applicationId)`; logic parse khong duoc nam truc tiep trong
route. Khi doi sang BullMQ, API va service contract phai giu nguyen.

## 5. Ranh gioi module

### `src/infrastructure/parsing/resume-parser.ts`

Chi chiu trach nhiem binary -> raw text:

```ts
parsePdfText(buffer): Promise<string>
parseDocxText(buffer): Promise<string>
parseResumeBuffer(buffer, mimeType): Promise<string>
```

Khong truy cap Prisma, auth, Application hoac Candidate.

### `src/domain/resume-parsing.ts`

Pure functions:

```ts
cleanParsedText(text, maxLength): string
extractCandidateInfo(text): { fullName?, email?, phone? }
isUnknownName(name): boolean
```

Khong import parser library hoac Prisma de co the unit test doc lap.

### `src/services/parse.service.ts`

Orchestrate storage, parser, extraction, RBAC va DB transaction. Day la noi duy
nhat quyet dinh parse status va Application transition.

### `src/infrastructure/queue/job-queue.ts`

MVP adapter chay inline. Khong chua business rule va khong nuot exception khong
duoc ghi nhan vao DB.

### API route

- Upload route: tao ho so va trigger parse.
- `POST /api/applications/:id/parse`: retry co auth + ownership scope.
- Route chi map request/response; khong tu cap nhat status.

## 6. Parse PDF dung cau truc dong

Khong noi tat ca `textContent.items` bang mot dau cach. Cach do bien ca trang CV
thanh mot dong, lam hong ten ung vien, section va dau vao AI.

MVP co the uu tien `hasEOL`:

```ts
for (const item of content.items) {
  if (!("str" in item)) continue;
  text += item.str;
  text += item.hasEOL ? "\n" : " ";
}
```

Neu CV van mat dong, nhom item theo toa do Y (`item.transform[5]`) voi tolerance
nho, sap xep theo X, sau do join tung dong. Test phai xac nhan CV that tao ra
nhieu dong, khong chi xac nhan `text.length > 0`.

PDF chi co anh se tra text rong va duoc danh dau `FAILED` voi thong diep:
"CV khong co lop van ban. Vui long tai len PDF co text hoac DOCX." OCR de phase
sau.

## 7. Quy tac cap nhat Candidate

Chi dien field khi:

- `fullName` hien tai la placeholder va ten trich xuat hop le.
- `email` hien tai rong va email trich xuat hop le.
- `phone` hien tai rong va phone trich xuat hop le.

Khong de xung dot unique email lam hong toan bo parse. Truoc khi update email:

1. Tim Candidate dang so huu email do.
2. Neu khong co, cho phep update.
3. Neu la chinh Candidate hien tai, khong can update.
4. Neu la Candidate khac, bo qua email update va van luu parse `SUCCESS`.

Phase 3 khong tu merge/relink Candidate. Co the log structured warning khong chua
raw CV text de xu ly data quality sau.

Tat ca update `ResumeFile`, Candidate va Application khi thanh cong phai nam
trong mot transaction.

## 8. State va retry

| Tinh huong | ResumeFile | Application |
|---|---|---|
| Moi upload | `PENDING` | `UPLOADED` |
| Parse thanh cong | `SUCCESS` | `PARSED` |
| Parse that bai | `FAILED` | giu `UPLOADED` |
| Retry FAILED thanh cong | `SUCCESS` | `PARSED` |
| Re-parse khi da PARSED | `SUCCESS` | giu `PARSED` |

Khong cho parse Application da vao HR state (`SHORTLISTED`, `INTERVIEW`,
`REJECTED`, `HOLD`) trong MVP. Khong cho endpoint client gui actor hoac status.

UI disable nut trong khi request dang chay. Server van phai kiem tra status de
double-click hoac request truc tiep khong pha state machine.

## 9. Error handling

Khong hien truc tiep message bat ky tu pdfjs, mammoth, Prisma hay filesystem len
UI. Map exception sang cac domain result co dinh:

| Code | HTTP | Message cho HR |
|---|---:|---|
| `RESUME_FILE_MISSING` | 422 | Khong tim thay file CV. Vui long tai lai. |
| `UNSUPPORTED_PARSE_TYPE` | 422 | Chi ho tro PDF va DOCX. |
| `PARSE_EMPTY` | 422 | Khong trich xuat duoc noi dung tu CV. |
| `PARSE_FAILED` | 422 | Khong the phan tich CV. Vui long kiem tra file. |
| `PARSE_NOT_ALLOWED` | 409 | Trang thai ho so khong cho phep phan tich lai. |

Chi log chi tiet ky thuat o server. Khong log buffer, parsed text, email, phone
hoac noi dung CV.

## 10. Test plan bat buoc

### Unit tests

- Normalize CRLF, blank lines, max length.
- Extract email va so dien thoai Viet Nam.
- Khong nhan heading/artifact `C O N T A C T` lam ten.
- PDF fixture that tao ra nhieu dong.
- DOCX fixture that parse duoc text.
- PDF image-only/empty tra ket qua rong.
- `.doc` va MIME la bi tu choi.

### Service/integration tests

- Success: `PENDING -> SUCCESS`, `UPLOADED -> PARSED`, parsedText duoc luu.
- Failure: `FAILED`, parseError an toan, Application van `UPLOADED`.
- Retry FAILED thanh cong.
- Khong ghi de Candidate data HR da nhap.
- Email trung Candidate khac khong lam parse fail.
- Recruiter khong duoc parse Application cua recruiter khac; ADMIN duoc phep.
- Khong parse application o HR state.

### API/UI checks

- Upload PDF/DOCX thanh cong.
- Upload `.doc`, file qua 10 MB, MIME gia bi chan truoc khi buffer.
- Detail page hien status, parsed text va error state.
- Retry button disable khi pending va an sau khi success.
- Response khong lo Prisma/path/stack trace.

## 11. Thu tu trien khai de xuat

1. Chot whitelist PDF/DOCX o backend, frontend va docs.
2. Hoan thien PDF line reconstruction va DOCX parser.
3. Hoan thien pure normalization/extraction helpers.
4. Hoan thien ParseService transaction va email-conflict rule.
5. Hoan thien retry API + RBAC + error mapping.
6. Hoan thien detail UI cho SUCCESS/FAILED/PENDING.
7. Them fixture tests va service integration tests.
8. Cap nhat seed, README, TASKS va handoff.
9. Chay gate: test, lint, build, Prisma validate, browser smoke test.

## 12. Definition of Done

Phase 3 chi duoc danh dau hoan thanh khi:

- [ ] Backend va UI chi nhan PDF/DOCX.
- [ ] Hai CV PDF that duoc parse thanh text nhieu dong.
- [ ] Mot DOCX fixture duoc parse thanh cong.
- [ ] PDF rong/image-only vao `FAILED` voi message than thien.
- [ ] Candidate email conflict khong lam rollback parse.
- [ ] State transition va retry dung bang o muc 8.
- [ ] Co test parser that va service integration, khong chi test helper.
- [ ] `npm test`, `npm run lint`, `npm run build`, `npx prisma validate` pass.
- [ ] Browser smoke test upload -> detail -> parsed text -> retry pass.
- [ ] README va `.docs/TASKS.md` dung voi implementation.

## 13. Cac diem can sua trong snapshot hien tai

1. `src/services/resume.service.ts` va upload UI van cho phep `.doc`, nhung parser
   tu choi `.doc`.
2. PDF parser dang join item bang dau cach, lam CV that thanh mot dong va khong
   extract duoc full name.
3. Candidate email update chua xu ly unique conflict.
4. Tests hien tai chu yeu bao phu pure helper, chua bao phu parser fixture va DB
   workflow.
5. README van ghi route HR status da bi xoa o Phase 2.

Agent nen xu ly theo thu tu P1: file contract -> PDF line structure -> Candidate
email conflict; sau do moi mo rong UI va tests.
