# Implementation Review By Codex

Review date: 2026-08-12

Scope reviewed:

- Phase 0 foundation
- Phase 1 business MVP backend
- Prisma schema and migration
- Authentication and authorization boundaries
- Job, Application, Resume, Decision and Note APIs
- Git baseline readiness

## Ket Luan

Kien truc tong the dung huong va code hien tai build duoc. Tuy nhien Phase 1
chua nen duoc xem la hoan tat va chua nen tao baseline commit cho den khi cac
blocking findings ben duoi duoc sua.

Agent can sua theo thu tu P1 -> P2, sau do ghi ket qua vao muc `Agent Response`
o cuoi file nay. Khong bat dau GUI truoc khi P1 pass.

## P1 - Blocking Findings

### P1.1 Source code FileStorage dang bi Git ignore

Evidence:

- `.gitignore` dang co pattern `storage/`.
- Pattern nay match ca `src/infrastructure/storage/file-storage.ts`.
- May hien tai build duoc vi file van ton tai tren disk, nhung clone moi se thieu
  module va build fail.

Required fix:

```gitignore
/storage/
/src/generated/
```

Xoa pattern trung lap neu co. Sau khi sua, phai kiem tra
`src/infrastructure/storage/file-storage.ts` hien trong `git status` va co the
duoc commit.

Acceptance criteria:

- Runtime directory `/storage/` van bi ignore.
- `src/infrastructure/storage/file-storage.ts` khong bi ignore.
- `src/generated/` van bi ignore.

### P1.2 Public API cho phep client tu nhan actor `system`

Evidence:

- `src/app/api/applications/[id]/status/route.ts` doc `actor` tu request body.
- Recruiter co the gui `{ "status": "PARSED", "actor": "system" }`.
- Nhu vay Application co the thanh `PARSED` khi parser chua chay.

Required fix:

- Public HR endpoint khong duoc nhan `actor` tu client.
- Neu giu endpoint nay cho HR, service call phai co actor co dinh la `hr`.
- System transition (`UPLOADED -> PARSED -> SCREENED`) chi duoc goi tu internal
  parser/evaluation workflow.
- Khong dung mot public boolean/header/query khac de thay the `actor`.

Acceptance criteria:

- Authenticated recruiter khong the tao system transition qua HTTP request.
- HR transition van di qua `canTransition`.
- Co unit test chung minh system va HR khong the chiem quyen cua nhau.

### P1.3 `HrDecision.aiEvaluationId` chua duoc rang buoc cung Application

Evidence:

- `src/services/decision.service.ts` ghi truc tiep `aiEvaluationId` tu input.
- Foreign key chi dam bao AiEvaluation ton tai, khong dam bao no thuoc `appId`.
- Decision cua Application A co the tham chieu evaluation cua Application B.

Required fix:

- Neu `aiEvaluationId` khac null, query evaluation bang ca hai dieu kien:
  `id = aiEvaluationId` va `applicationId = appId`.
- Thuc hien validation trong cung transaction tao decision.
- Neu khong match, tra domain error ro rang, khong ghi decision/status.

Acceptance criteria:

- Evaluation cung Application duoc chap nhan.
- Evaluation cua Application khac bi tu choi.
- Khi bi tu choi, Application status va HrDecision history khong thay doi.

### P1.4 Upload khong co Resume van tao Application va enqueue parse

Evidence:

- `POST /api/applications` cho phep `resume` null.
- `createApplicationWithResume` van tao Candidate + Application khi khong co file.
- Route van goi `enqueueResumeParse(application.id)`.
- Ket qua la Application `UPLOADED` khong co ResumeFile va khong the parse.

Required fix:

- Endpoint upload CV phai bat buoc co `resume` hop le.
- Validate file truoc khi tao Candidate/Application.
- Chi enqueue parse sau khi transaction thanh cong va ResumeFile ton tai.
- Neu sau nay can tao Application thu cong khong co CV, tao use case/endpoint
  rieng voi status va nghiep vu ro rang.

Acceptance criteria:

- Request thieu file bi tu choi va khong tao DB record.
- File sai loai/qua lon bi tu choi va khong tao DB record/file rac.
- Request hop le tao Candidate, Application va ResumeFile dung quan he.
- Queue chi nhan application co ResumeFile.

## P2 - Important Improvements

### P2.1 Query filters chua validate day du

- `listJobs` cast `status` truc tiep sang Prisma type.
- `listApplicationsForUser` cast `recommendation` truc tiep.
- `page=abc` tao `NaN`; GET routes khong boc `handleServiceError`.

Required fix:

- Tao Zod schema cho query cua Job list va Application list.
- Invalid filter/page/pageSize phai tra 400, khong tra 500.

### P2.2 Internal error message dang tra thang cho client

`handleServiceError` tra `Error.message` ca khi status la 500. Prisma/filesystem
error co the lam lo chi tiet noi bo.

Required fix:

- Known domain errors duoc map ro rang.
- Unknown errors log o server va client chi nhan `Internal server error`.

### P2.3 Resume filename va file content can hardening

- `Content-Disposition` dung filename upload truc tiep.
- Validation hien tin vao MIME type do client cung cap.

Required fix:

- Encode/sanitize filename dung chuan Content-Disposition.
- Kiem tra extension phu hop MIME; uu tien magic-byte/file signature validation.
- Khong render inline mot file khong duoc xac minh an toan.

### P2.4 Them test cho business rules quan trong

Toi thieu can co test cho:

- `canTransition` voi actor system va hr.
- RBAC recruiter/admin cho Job va Application.
- Upload rollback va missing resume.
- HrDecision transaction va evaluation ownership.
- Current AiEvaluation snapshot khi Phase 4 duoc bat dau.

## Git And Project Readiness

Repository da duoc khoi tao Git va da co commit Create Next App. Khong chay
`git init` lai.

Truoc baseline commit:

1. Sua tat ca P1.
2. Tao `.env.example` khong co secret va cho phep file nay duoc commit bang
   `!.env.example` sau pattern `.env*`.
3. Cap nhat README mac dinh thanh huong dan HireLens: requirements, env, Docker,
   migrate, seed, dev, demo accounts.
4. Chay verification checklist ben duoi.
5. Chay `/init` de cap nhat `AGENTS.md` voi context HireLens; giu nguyen block
   Next.js tu sinh.

## Verification Checklist

Agent phai chay va bao cao ket qua:

```text
npm run lint
npm run build
npx prisma validate
npx prisma migrate status
git diff --check
git check-ignore -v src/infrastructure/storage/file-storage.ts
```

Lenh `git check-ignore` cuoi phai khong tra ve ignore rule cho source file.

Them test command sau khi bo sung Vitest. Khong danh dau Phase 1 DONE neu chi
build pass ma chua test cac business rule P1.

## Agent Response

Status: RESOLVED

Files changed:
- `.gitignore` — `/storage/`, `/src/generated/` (co dau gach dau), `!.env.example`, bo `.docs` khoi ignore
- `src/services/application.service.ts` — tach HR vs System transition; resume bat buoc; query schema Zod; default page/pageSize
- `src/app/api/applications/[id]/status/route.ts` — bo actor khoi body, chi HR transition
- `src/app/api/applications/route.ts` — resume bat buoc + query schema Zod
- `src/app/api/jobs/route.ts` — query schema Zod + boc handleServiceError
- `src/services/job.service.ts` — them ListJobsQuerySchema
- `src/services/decision.service.ts` — P1.3: validate aiEvaluationId thuoc cung Application (trong transaction)
- `src/services/resume.service.ts` — magic-byte validation, sanitize filename, Content-Disposition RFC 5987
- `src/app/api/applications/[id]/resume/route.ts` — buildContentDisposition + nosniff
- `src/lib/api.ts` — P2.2: known vs unknown error (log server, generic message)
- `vitest.config.ts`, `tests/*` (transitions, application.service, decision.service, helpers, setup) — moi them
- `.env.example`, `README.md` — moi them/update
- `package.json` — them script test

Findings resolved:
- P1.1: `/storage/` chi ignore root; `src/infrastructure/storage/file-storage.ts` khong bi ignore (git check-ignore exit=1); `src/generated/` van bi ignore.
- P1.2: endpoint HR khong nhan actor, luon `hr`; system transition tach thanh `transitionApplicationStatusSystem` chi goi tu internal; co unit+integration test.
- P1.3: trong transaction, query `id = aiEvaluationId AND applicationId = appId`; khong match -> EVALUATION_NOT_FOR_APPLICATION (422), status + history khong doi.
- P1.4: upload bat buoc co resume hop le; file rong/sai type/sai magic bytes -> tu choi, khong tao DB record; chi enqueue sau khi ResumeFile ton tai.

Verification:
- lint: pass (0 error, 0 warning)
- build: pass (exit 0)
- prisma validate: valid
- migrate status: up to date
- tests: 18 passed (3 files) — canTransition, RBAC, upload rollback, missing resume, magic bytes, decision ownership, HR/system isolation
- git ignore check: `src/infrastructure/storage/file-storage.ts` khong bi ignore

Remaining risks:
- Vitest integration tests can docker DB (hirelens_test) dang chay; chua co CI.
- `npm run build` van co warning Turbopack ve package-lock.json ben ngoai git repo (khong anh huong build).
- Phase 3/4 chua bat: AiProvider interface + parser worker chua duoc tao (queue dang stub).
