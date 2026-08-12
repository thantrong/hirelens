# HireLens - Codex Answers To Open Design Questions

File nay tra loi cac cau hoi trong `.docs/OPEN_QUESTIONS.md`.

Muc tieu: chot quyet dinh thiet ke du de bat dau Phase 1, khong over-engineer.

## 1. Scope & MVP

### Q1.1 - Ranh gioi MVP

MVP nen tap trung vao core flow:

```text
HR creates Job/JD -> uploads resumes -> system creates applications -> applications can be reviewed, ranked later by AI -> HR makes decision
```

Trong MVP co the co dashboard tong quan, nhung chi nen la dashboard co ban cho Recruiter:

- total jobs
- open jobs
- total applications
- applications by status

Admin dashboard nen de phase sau.

Tinh nang "mo" nen de phase sau:

- multi-company
- email notification
- interview calendar
- audit log day du
- AI prompt management UI
- analytics nang cao

### Q1.2 - Admin role trong MVP

Giu enum `ADMIN | RECRUITER` ngay tu dau, nhung khong can build admin UI phuc tap.

Ly do:

- role nay khong lam phinh DB nhieu
- de seed 1 admin account neu can
- giup auth/RBAC co du nen tang

MVP UI co the chi can Recruiter flow.

### Q1.3 - So luong CV / Jobs ky vong

MVP target:

- 1 Recruiter co the tao 10-50 jobs demo.
- Moi job co the upload 20-100 CV.
- Khong can batch hang ngan CV.

Upload nhieu CV nen co, nhung co the xu ly theo tung file va hien status.

Pagination can co tu dau cho list:

- jobs
- applications
- candidates

## 2. Stack & Architecture

### Q2.1 - Chon stack

Chon phuong an C nhe nhung implement theo muc don gian:

```text
Next.js full-stack + Prisma + PostgreSQL
Worker/queue lightweight later for parse/AI
```

Phase 1 co the bat dau nhu A:

```text
Next.js app routes/server actions + Prisma
```

Nhung thiet ke code de sau nay tach worker cho parse/AI.

Khong chon B luc dau vi tang ops va toc do hoc cham lai. Project ca nhan nen uu tien hoan thanh san pham.

### Q2.2 - Background job

Phase 1:

- chua can Redis/BullMQ
- resume upload co the luu file + tao ResumeFile status `PENDING`
- parsing co the lam sync cho tung file o MVP nho, hoac trigger bang API action rieng

Phase AI:

- them job queue neu parse/AI cham
- neu deploy tren Railway, co the them Redis + BullMQ

De tranh lock kien truc, nen tao abstraction:

```text
enqueueResumeParse(applicationId)
enqueueAiEvaluation(applicationId)
```

Ban dau function nay co the chay inline. Sau nay doi sang BullMQ.

### Q2.3 - Auth

Dung Auth.js/NextAuth neu di theo Next.js.

Can co:

- session
- role in session
- middleware/helper check role
- route/API scoping theo user

Chua can refresh token custom.

### Q2.4 - Ngon ngu/ORM

Chot:

```text
TypeScript + Prisma + PostgreSQL
```

Drizzle tot, nhung Prisma phu hop hon cho project CV-ready vi:

- schema de doc
- migration de hoc
- relation ro
- copilot/codex de review hon

## 3. Data Model & Database Design

### Q3.1 - Current evaluation

Quy tac:

`currentScore` va `currentRecommendation` tren Application la snapshot cua **AiEvaluation moi nhat thanh cong duoc gan la current**.

Khong dung score cao nhat.
Khong phu thuoc HR xac nhan.

Nen them field vao `AiEvaluation`:

- `status`: PENDING | SUCCESS | FAILED
- `isCurrent`: Boolean
- `errorMessage`: String?

Writer duy nhat:

- service layer `AiEvaluationService` hoac transaction `setCurrentEvaluation(applicationId, evaluationId)`

Khi evaluation thanh cong:

1. tao AiEvaluation SUCCESS
2. set cac AiEvaluation khac cua Application `isCurrent = false`
3. set evaluation moi `isCurrent = true`
4. update Application.currentScore/currentRecommendation/status

Tat ca trong mot transaction.

### Q3.2 - HrDecision co can tham chieu AiEvaluation khong?

Co, nen them optional FK:

```text
HrDecision.aiEvaluationId nullable
```

Ly do:

- audit ro HR quyet dinh dua tren ban AI nao
- neu chay lai AI, decision cu van co context

Nullable de van cho phep HR quyet dinh khi chua co AI.

### Q3.3 - Dedup Candidate

Dung rule thuc dung:

- email la unique neu co
- neu khong co email, tao Candidate moi
- phone khong nen unique tuyet doi o MVP

Prisma/Postgres:

- `Candidate.email` nullable
- unique index tren email se cho phep nhieu null trong Postgres

Khi upload/parse:

1. neu parse duoc email -> find Candidate by email
2. neu co -> reuse
3. neu khong -> create moi

Phase sau moi them fuzzy matching theo phone/name/linkedin.

### Q3.4 - DB enum hay string union

Chon compromise:

- Dung DB enum cho cac gia tri on dinh: `UserRole`, `JobLevel`, `JobStatus`, `ParseStatus`.
- Dung string column + TypeScript union/Zod enum cho cac gia tri co kha nang thay doi nhieu: `ApplicationStatus`, `FitRecommendation`, `HrDecisionType`.

Neu muon Prisma schema don gian cho hoc tap, co the dung enum tat ca trong MVP. Nhung neu architect uu tien migrate linh hoat, string cho status/recommendation la tot hon.

Khuyen nghi cho project nay:

```text
Use Prisma enums for all in first MVP if simplicity matters.
Use string + app-level validation if you want more production-like design.
```

Quyet dinh cuoi: di theo **Prisma enums tat ca** cho version dau, vi project ca nhan can de doc, de demo. Ghi note rang production co the doi status thanh lookup/string.

### Q3.5 - parsedText luu dau?

MVP:

- luu `parsedText` truc tiep trong `ResumeFile`
- luu file goc trong local uploads hoac private storage

CV text vai tram KB la chap nhan duoc cho MVP.

Phase sau:

- file goc dua len S3/R2
- parsed text lon co the tach sang storage hoac search index

### Q3.6 - Index cho ranking query

Can them index:

- `Application(jobId, currentScore)`
- `Application(jobId, status)`
- `Application(jobId, currentRecommendation)`
- `Application(candidateId)`
- `Job(createdById)`
- `ResumeFile(applicationId)` unique
- `AiEvaluation(applicationId, isCurrent)`
- `Candidate(email)` unique

Prisma khong ho tro DESC index ro nhu raw SQL don gian, index `(jobId, currentScore)` la du cho MVP.

### Q3.7 - JSON schema versioning

Nen them version nhe:

- `AiEvaluation.schemaVersion`
- `AiEvaluation.promptVersion`

Default:

```text
schemaVersion = "resume-evaluation-v1"
promptVersion = "resume-screening-v1"
```

Khong can version cho `Job.requiredSkills` ngay, nhung co the quy uoc JSON shape trong code.

## 4. State Machine

### Q4.1 - ApplicationStatus transition

De don gian, tach y nghia:

System statuses:

- UPLOADED
- PARSED
- SCREENED

HR decision/status:

- SHORTLISTED
- INTERVIEW
- REJECTED
- HOLD

Trong MVP co the van dung chung `Application.status`, nhung can rule:

- system ghi: UPLOADED, PARSED, SCREENED
- HR ghi: SHORTLISTED, INTERVIEW, REJECTED, HOLD

Cho phep HR doi qua lai giua:

- HOLD -> SHORTLISTED
- SHORTLISTED -> INTERVIEW
- HOLD -> REJECTED
- SHORTLISTED -> REJECTED

Co the cho phep override linh hoat trong MVP, nhung validate nhung transition vo ly neu can.

Audit log:

- full AuditLog de phase sau
- MVP da co `HrDecision` va `RecruiterNote`, du de theo doi quyet dinh

### Q4.2 - Job CLOSED

Khi `Job.status = CLOSED`:

- chan upload CV moi
- chan tao Application moi
- van cho xem va xu ly Application cu
- van cho HR cap nhat decision/note tren application cu

## 5. AI Pipeline

### Q5.1 - AiProvider abstraction

Co, nen tao interface tu dau:

```text
evaluateResume(job, resumeText) -> AiEvaluationResult
```

Provider MVP:

- OpenAI API hoac OpenAI-compatible API

Nen luu:

- model
- promptVersion
- schemaVersion
- rawResultJson

### Q5.2 - Validate AI output

Bat buoc validate bang Zod truoc khi persist thanh SUCCESS.

Khi fail:

- tao AiEvaluation status FAILED
- luu errorMessage
- khong update Application.currentScore
- Application.currentRecommendation giu UNKNOWN neu chua co score

Retry:

- MVP: retry manual bang nut "Run evaluation again"
- Phase sau: auto retry 1-2 lan

### Q5.3 - Idempotency

MVP:

- chong double-click o UI
- neu co evaluation PENDING cho application thi khong tao cai moi

Nen them field:

- `AiEvaluation.inputHash`

Unique de phase sau:

```text
unique(applicationId, promptVersion, inputHash)
```

Input hash tao tu:

- job description
- required skills
- nice-to-have skills
- parsed resume text
- prompt version

## 6. Security & File Storage

### Q6.1 - CV la PII

Lam dung tu dau:

- khong dat CV trong public static folder
- file download/preview qua authenticated endpoint
- check user co quyen xem application truoc khi tra file
- gioi han file type: PDF, DOCX
- gioi han file size: 5-10 MB/file cho MVP
- khong log raw CV text

MVP local:

- luu file trong private uploads folder ngoai public

Deploy:

- S3/R2 private bucket hoac UploadThing private mode

### Q6.2 - RBAC scope

MVP single-tenant:

- RECRUITER chi thay Job/Application do minh tao/upload
- ADMIN thay tat ca

Query phai scope theo:

```text
Job.createdById = currentUser.id
```

Application access di qua Job.

## 7. Non-Functional

### Q7.1 - Testing

MVP coverage vua du:

- unit test pure functions:
  - status transition
  - AI output validation
  - score/recommendation mapping
- integration test cho Prisma service neu co thoi gian

Chua can testcontainers neu lam project ca nhan nhanh. Co the dung test DB rieng hoac mock repository.

### Q7.2 - Observability

MVP:

- console/server logging co cau truc vua du
- log event quan trong: upload, parse failed, AI failed
- khong log CV raw text

`aiWasHelpful` / `aiAccuracyRating` nen giu trong `HrDecision`, vi day la feedback de cai thien prompt/scoring sau nay.

### Q7.3 - Deployment

Target:

- local first
- Vercel cho Next.js
- Railway cho PostgreSQL

Neu dung local private uploads, deploy can doi sang object storage. Vi vay code nen abstract file storage:

```text
saveResumeFile(file) -> storedFile
getResumeFile(fileId) -> stream/url
```

CI/CD chua bat buoc ngay.

### Q7.4 - Single-tenant

MVP single-tenant la chap nhan duoc.

Khong them `tenantId/companyId` ngay neu muon gon.

Nhung neu muon production-like hon, co the them `Company` tu dau. Tuy nhien project ca nhan se tang scope.

Quyet dinh:

- MVP khong them Company.
- Scope data theo `createdById`.
- Phase sau neu them Company thi refactor Job thuoc Company, User thuoc Company.

## 8. High-Risk Decisions Summary

### 1. Writer duy nhat cua currentScore

`AiEvaluationService` ghi trong transaction khi evaluation SUCCESS.

### 2. State machine

System ghi UPLOADED/PARSED/SCREENED.
HR ghi SHORTLISTED/INTERVIEW/REJECTED/HOLD.
AuditLog de phase sau.

### 3. Dedup Candidate

Dedup theo email neu co. Neu khong co email thi tao Candidate moi.

### 4. DB enum vs string union

Dung Prisma enums cho MVP de don gian. Ghi note production co the doi status linh hoat hon.

### 5. Async processing

Phase 1 inline/lightweight. Tao abstraction enqueue tu dau. BullMQ + Redis de phase AI/scale.

### 6. File storage + PII

Private file storage, authenticated endpoint, no public CV URLs, limit file type/size.

### 7. AI provider + validation

Co `AiProvider` interface, Zod validation, `AiEvaluation.status`, `promptVersion`, `schemaVersion`, `rawResultJson`.

## 9. Schema Adjustments Recommended

Nen cap nhat draft DB them cac field sau:

### AiEvaluation

- status: PENDING | SUCCESS | FAILED
- isCurrent: Boolean
- errorMessage: String?
- promptVersion: String
- schemaVersion: String
- inputHash: String?

### HrDecision

- aiEvaluationId: String?

### Candidate

- email unique nullable

### Application

- indexes on jobId/status/currentScore/currentRecommendation

