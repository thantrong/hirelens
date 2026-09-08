# HireLens - System Design & Build Direction

> File chot thiet ke toan he thong, tong hop tu:
> - `.docs/PROJECT_BRIEF.md`, `.docs/DATABASE_DESIGN.md`, `.docs/TASKS.md`
> - `.docs/OPEN_QUESTIONS.md` (cau hoi thiet ke)
> - `.docs/CODEX_ANSWERS.md` (cau tra loi Codex)
> - Phan tich phan bien cua Software Architect (tinh chinh ben duoi)
>
> Trang thai: **CHOT - san sang bat dau Phase 1**

---

## 1. Muc Tieu & Pham Vi

HireLens la he thong AI CV Screening & Candidate Tracker cho HR/Recruiter.

Core flow:

```text
JD + nhieu CV -> parse CV -> AI danh gia -> xep hang ung vien -> HR quyet dinh
```

MVP (Phase 1-5 theo TASKS.md):

- HR tao Job/JD, upload nhieu CV.
- He thong parse CV, tao Candidate + Application.
- `Application` la entity trung tam (score thuoc Application, KHONG thuoc Candidate).
- AI tao score/recommendation/summary/skills/reasoning/interview questions.
- HR xem danh sach xep hang, quyet dinh SHORTLIST/INTERVIEW/REJECT/HOLD, ghi note.

Khong lam trong MVP:

- Train lai model, email, calendar, payment, multi-company, full ATS, chatbot.

**Nguyen tac bat bien:**

1. He thong phai chay duoc **chua co AI** truoc (Phase 1 -> 3), AI them sau (Phase 4).
2. AI **khong bao gio** ra quyet dinh cuoi cung - HR luon override.
3. AI output phai **co cau truc** (JSON + Zod validate), khong luu text tho.
4. Chot truoc schema DB moi bat dau lam UI.

---

## 2. Cong Nghe & Framework (Quyet Dinh)

### 2.1 Stack chot

```text
Language:      TypeScript (strict)
Framework:     Next.js 14+ (App Router) - full-stack monolith
ORM:           Prisma ORM + PostgreSQL
Auth:          Auth.js (NextAuth v5) - credentials + session, role trong session
Validation:    Zod (server + AI output)
UI:            Tailwind CSS + shadcn/ui (component library)
Background:    Abstraction queue (inline trong MVP, BullMQ + Redis khi scale)
File storage:  Abstraction - local private disk (MVP) -> S3/R2 (deploy)
Testing:       Vitest (unit test pure functions)
Env:           Node 20+, pnpm
```

### 2.2 Ly do chon

| Quyet dinh | Ly do |
|---|---|
| Next.js full-stack (khong tach API rieng) | Project ca nhan, uu tien hoan thanh san pham. Giam ops, tang toc do. Co the tach worker/API sau. |
| Prisma + PostgreSQL | Schema de doc, migration de hoc, relation ro - phu hop CV-ready va de review. |
| Auth.js | San session + role, khong can tu build JWT. Password hash bang `bcrypt`/`argon2`, khong luu plain text. |
| Zod | Mot nguon dung chung cho validate input + AI output + TS type. |
| Abstraction queue + storage | Tranh lock kien truc, de chuyen doi khi deploy/scale. |

### 2.3 Kien truc chuan bi cho future

- CRUD chay inline (monolith). Parse/AI tach sau qua abstraction:
  - `enqueueResumeParse(applicationId)`
  - `enqueueAiEvaluation(applicationId)`
- File storage qua abstraction:
  - `saveResumeFile(file) -> storedFile`
  - `getResumeFile(fileId) -> stream/url`
- Khong dung Redis/BullMQ o Phase 1. Them khi AI/parse cham va deploy tren Railway.

### 2.4 Tinh chinh quan trong (tu Architect)

1. **API Route Handlers cho write ops** (upload, decision, evaluation trigger), Server Actions chi cho form don gian. Ly do: de tach worker/client sau ma khong viet lai endpoint.
2. **Vercel + Prisma can connection pooling** (Neon/Supabase/pgBouncer hoac Prisma serverless driver). Day la bug deploy kinh dien - quyet dinh tu dau.
3. **Prisma enum MVP + TS union mirror** - xem 2.5.
4. **State machine define ngay** bang pure function `canTransition` - xem 5.2.
5. **DESC index** Prisma ho tro san `@index([jobId, currentScore(sort: Desc)])` - khong can raw SQL.

### 2.5 Chien luoc enum (quyet dinh cuoi)

- Dung **Prisma enum** cho gia tri on dinh: `UserRole`, `JobLevel`, `JobStatus`, `ParseStatus`.
- Dung **Prisma enum MVP + TS/Zod single source of truth** cho gia tri hay doi: `ApplicationStatus`, `FitRecommendation`, `HrDecisionType`.
- Quy uoc: moi khi doc enum nay, **chỉ doc tu file `src/domain/enums.ts`** (khong hard-code rải rac). Sau nay doi sang string column chi la thay type, khong refactor.

---

## 3. Kien Truc Tong The

### 3.1 Layers

```text
┌─────────────────────────────────────────────┐
│  Presentation (Next.js App Router)          │
│  pages: login, dashboard, jobs, applications│
├─────────────────────────────────────────────┤
│  Application Layer (services)               │
│  JobService, ApplicationService,            │
│  EvaluationService, DecisionService,        │
│  FileStorageService                         │
├─────────────────────────────────────────────┤
│  Domain (pure, khong phu thuoc framework)   │
│  enums, types, canTransition, scoring rules │
├─────────────────────────────────────────────┤
│  Infrastructure                             │
│  Prisma/PostgreSQL, Auth.js, Queue (abstrac)│
│  FileStorage (abstrac), AiProvider (abstrac)│
└─────────────────────────────────────────────┘
```

Nguyen tac:

- Domain la **pure functions** -> test khong can DB.
- Application layer gom business logic + transaction.
- Infrastructure cung cap abstraction, de swap (storage, AI provider, queue).

### 3.2 Luong upload + screening

```mermaid
sequenceDiagram
    participant HR
    participant App as Next.js App
    participant DB as PostgreSQL
    participant FS as FileStorage
    participant Q as Queue (abstrac)
    participant AI as AiProvider

    HR->>App: Upload CV (multipart)
    App->>FS: saveResumeFile(file)
    App->>DB: create Candidate snapshot rieng cho CV nay
    App->>DB: create Application (UPLOADED)
    App->>DB: create ResumeFile (PENDING, lien ket Application)
    App->>Q: enqueueResumeParse(applicationId)
    Q->>App: worker parse PDF/DOCX -> text
    App->>DB: update ResumeFile (SUCCESS) + Application (PARSED)
    Note over App: --- Phan AI (Phase 4) ---
    App->>Q: enqueueAiEvaluation(applicationId)
    Q->>AI: evaluateResume(job, resumeText)
    AI-->>Q: AiEvaluationResult (JSON)
    Q->>App: Zod validate
    App->>DB: create AiEvaluation (SUCCESS, isCurrent=true)
    App->>DB: tx: set current + update Application.currentScore
    HR->>App: Xem ranking / quyet dinh / note
```

### 3.3 Cau truc thu muc du kien

```text
hirelens/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── app/                  # Next.js App Router (pages, api routes)
│   │   ├── (auth)/           # login
│   │   ├── dashboard/
│   │   ├── jobs/
│   │   └── api/              # route handlers cho write ops
│   ├── domain/               # pure: enums.ts, types.ts, transitions.ts
│   ├── services/             # application layer (transaction, business logic)
│   ├── infrastructure/
│   │   ├── prisma/
│   │   ├── storage/          # FileStorage interface + Local impl
│   │   ├── queue/            # enqueue abstraction (inline MVP)
│   │   └── ai/               # AiProvider interface + OpenAI impl
│   ├── lib/                  # auth, zod schemas, utils
│   └── components/
├── .env / .env.example
└── package.json
```

---

## 4. Data Model - Schema Prisma Chot

Schema day du tai `.docs/` ben duoi la ban tham khao. Cac model:

### Entity Relationships

```mermaid
erDiagram
    USER ||--o{ JOB : "tao"
    JOB ||--o{ APPLICATION : "co"
    CANDIDATE ||--o{ APPLICATION : "ung tuyen"
    APPLICATION ||--o| RESUME_FILE : "co"
    APPLICATION ||--o{ AI_EVALUATION : "co"
    APPLICATION ||--o{ HR_DECISION : "co"
    APPLICATION ||--o{ RECRUITER_NOTE : "co"
    USER ||--o{ RESUME_FILE : "upload"
    USER ||--o{ RECRUITER_NOTE : "viet"
    USER ||--o{ HR_DECISION : "tao"
    AI_EVALUATION ||--o{ HR_DECISION : "referenced by"
```

### 4.1 Fields them so voi draft ban dau (theo Codex + Architect)

```text
AiEvaluation:
  + status: PENDING | SUCCESS | FAILED
  + isCurrent: Boolean
  + errorMessage: String?
  + promptVersion: String
  + schemaVersion: String
  + inputHash: String?

HrDecision:
  + aiEvaluationId: String? (nullable FK -> AiEvaluation)

Candidate:
  email nullable, co index nhung KHONG unique
  moi CV/Application co mot Candidate snapshot rieng

Application:
  index (jobId, status)
  index (jobId, currentScore DESC)
  index (jobId, currentRecommendation)
  index (candidateId)
```

### 4.2 Luu y

- `parsedText` luu trong `ResumeFile` MVP (chau chau tram KB OK). Phase sau tach sang storage/search.
- File goc luu local private uploads (ngoai public), deploy doi sang S3/R2.
- `ResumeFile`: dung `storageKey`/`filePath` (khong dung `fileUrl`) cho MVP private storage.
- `ResumeFile.applicationId` la `String @unique` (1 Application - 1 ResumeFile o MVP).
- JSON fields (skills, strengths, ...) giu nguyen + `schemaVersion` tren AiEvaluation.

---

## 5. Business Rules (Domain)

### 5.1 Current evaluation - writer duy nhat

Quy tac: `currentScore` / `currentRecommendation` tren Application la snapshot cua **AiEvaluation moi nhat thanh cong duoc gan current** (KHONG phai score cao nhat, KHONG phu thuoc HR).

Khi evaluation thanh cong, `EvaluationService` chay **1 transaction**:

1. Tao AiEvaluation `SUCCESS`, `isCurrent = true`.
2. Set tat ca AiEvaluation khac cua Application `isCurrent = false`.
3. Update `Application.currentScore` / `currentRecommendation` / status (`SCREENED`).
4. Khi fail: tao AiEvaluation `FAILED` + `errorMessage`, khong update score, `currentRecommendation` giu `UNKNOWN`.

### 5.2 State machine - canTransition (pure function)

Tach y nghia status:

```text
System dat:  UPLOADED -> PARSED -> SCREENED
HR dat:       SHORTLISTED | INTERVIEW | REJECTED | HOLD
```

`canTransition(from, to, actor)` cho phep (toi thieu cho MVP):

```text
PARSED/SCREENED -> SHORTLISTED | INTERVIEW | REJECTED | HOLD
HOLD        -> SHORTLISTED | REJECTED
SHORTLISTED -> INTERVIEW | REJECTED
INTERVIEW   -> REJECTED | SHORTLISTED (neu can)
```

- Chan cac buoc nhay vo ly (VD: REJECTED -> INTERVIEW).
- AuditLog day du de phase sau; MVP da co `HrDecision` + `RecruiterNote` de theo doi.
- Quy uoc: system status khong phai la "decision".
  - Comment bat buoc trong Prisma/service:
    `Application.status is a workflow state, not the final hiring decision.
     The detailed HR decision history is stored in HrDecision.`
  - Review Codex: chap nhan dung chung `Application.status` cho MVP vi service
    validate tot; neu tach 2 field (processingStatus + pipelineStatus) se ro hon
    nhung tang scope - de phase sau.

### 5.3 Candidate snapshot theo CV

- Moi lan upload CV tao mot Candidate snapshot rieng cho Application do.
- `Candidate.email` va `phone` khong unique; trung thong tin lien he khong phai xung dot.
- Parser va AI chi dien field con trong tren snapshot hien tai, khong tu dong merge CV.
- Neu can hop nhat mot nguoi tren nhieu CV, phase sau them Person/Profile entity va thao tac merge co audit.

### 5.4 Current decision (HrDecision)

- Application co nhieu HrDecision (history).
- MVP dung **Option A**: query HrDecision moi nhat theo `createdAt DESC`.
- Neu ranking table can filter nhanh theo decision -> them `Application.currentDecision` snapshot sau.

### 5.5 Job CLOSED

- Chan upload CV moi + tao Application moi.
- Van cho xem/xu ly Application cu, HR van cap nhat decision/note.

---

## 6. AI Pipeline (Chuan bi cho Phase 4)

Chi tiet boundary va contract hien tai: `.docs/PHASE_3_TO_4_DESIGN.md`.
Provider demo hien tai: `.docs/PHASE_4_GEMINI_DESIGN.md`.

- Interface `AiProvider`:
  - `understandResume(parseArtifact, currentCandidate) -> ResumeUnderstandingResult`
  - `evaluateResume(jobSnapshot, resumeUnderstanding) -> AiScreeningResult`
  - MVP demo: Google `gemini-3.5-flash-lite` qua native `generateContent` API.
  - Fake provider phai khoa workflow/tests truoc khi goi live provider.
- Zod validate toan bo AI output; service verify evidence va tu tinh total score
  truoc khi persist `SUCCESS`.
- AI chi de xuat Candidate patch cho field con thieu. Service chi auto-apply khi
  value hop le, evidence ton tai, confidence HIGH va field van trong; khong ghi
  de du lieu HR.
- Luu: `model`, `promptVersion`, `schemaVersion`, `rawResultJson`, `inputHash`.
- Idempotency:
  - Chong double-click o UI.
  - Co evaluation PENDING -> khong tao cai moi.
  - Unique (applicationId, promptVersion, inputHash) cho phase sau.
- Retry: manual de bao toan quota demo; 429/503 khong tao diem gia.

---

## 7. Security & File Storage

- CV la PII:
  - Khong dat trong public static folder.
  - Local storage quy uoc: `storage/resumes/` (ngoai `public/`).
  - DB luu `storageKey`/`filePath` noi bo, KHONG luu public URL.
  - Download/preview qua **authenticated endpoint** + check quyen xem Application.
  - Gioi han file type PDF/DOCX, size 5-10MB.
  - Khong log raw CV text.
- RBAC (single-tenant MVP):
  - RECRUITER chi thay Job/Application do minh tao (`Job.createdById = currentUser.id`).
  - ADMIN thay tat ca.
  - Application access di qua Job.

---

## 8. Dinh Huong Xay Dung (Roadmap)

Theo `TASKS.md`, khong lam UI truoc khi schema ro.

### Giai doan 0 - Foundation
- [ ] Init Next.js (TypeScript, App Router, Tailwind, shadcn/ui).
- [ ] Setup PostgreSQL local (Docker).
- [ ] Setup Prisma + schema day du + migration.
- [ ] Seed data mau (admin, 1 recruiter, jobs, candidates, applications).
- [ ] Cau truc folder (domain/services/infrastructure) + enums.ts.

### Giai doan 1 - Business MVP (khong AI)
- [ ] Auth (Auth.js credentials + role).
- [ ] Job CRUD.
- [ ] Candidate + Application models.
- [ ] Resume upload placeholder (save file + ResumeFile PENDING).
- [ ] Application list (pagination, scope theo user).
- [ ] Application status update (canTransition).
- [ ] Recruiter notes.
- [ ] HR decision (HrDecision + aiEvaluationId nullable).

### Giai doan 2 - GUI & Dashboard
- Login, dashboard tong quan (total/open jobs, total applications, by status), job list/create/detail, upload CV, ranking table, application detail, filter/sort, status badges, empty/loading/error states.

### Giai doan 3 - Resume Parsing
- Parse PDF/DOCX (pdf-parse / mammoth hoac docx), luu parsedText, extract name/email/phone, cap nhat parse status.

### Giai doan 4 - AI Screening
- AiProvider + Zod schema, luu AiEvaluation, transaction set current, hien thi score/summary/skills/reasoning/questions.

### Giai doan 5 - Polish & CV-ready
- Seed, README, screenshots, demo, deploy (Vercel + Railway/Neon), tests critical flows.

---

## 9. Deployment

- Local first (Docker PostgreSQL).
- Deploy: Vercel (Next.js) + Railway hoac Neon (PostgreSQL co connection pooling).
- Local private uploads -> khi deploy doi sang S3/R2 private (da co abstraction).
- CI/CD chua bat buoc ngay.

---

## 10. Risks & Future

- Scope creep thanh full ATS - bam scope MVP.
- Vercel + Prisma connection pool - giai quyet tu dau (Neon/Supabase/serverless driver).
- AI output bien thien - Zod + fallback bat buoc.
- Denormalize currentScore drift - chi writer duy nhat la EvaluationService (transaction).
- Prisma enum migration - dung TS mirror + ghi nhan production co the doi string.
- Single-tenant - chap nhan refactor khi them Company (de phase sau).

---

## 11. ADR / Decisions Log

| # | Quyet dinh | Trang thai |
|---|---|---|
| ADR-001 | Next.js full-stack + Prisma + PostgreSQL | CHOT |
| ADR-002 | Auth.js + role trong session | CHOT |
| ADR-003 | Application la entity trung tam, score khong thuoc Candidate | CHOT |
| ADR-004 | AiEvaluation la history append-only + current snapshot tren Application | CHOT |
| ADR-005 | HrDecision.aiEvaluationId nullable (audit) | CHOT |
| ADR-006 | Candidate snapshot theo CV; khong dedup theo email/phone | CHOT |
| ADR-007 | Prisma enum MVP + TS/Zod mirror cho status/recommendation | CHOT |
| ADR-008 | Queue + FileStorage abstraction, inline MVP | CHOT |
| ADR-009 | API Route Handlers cho write ops | CHOT |
| ADR-010 | Vercel + connection pooling tu dau | CHOT |
