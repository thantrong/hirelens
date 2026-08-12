# System Design Review By Codex

Review file: `.docs/SYSTEM_DESIGN.md`

Ket luan: ban design da du tot de bat dau Phase 1. Huong di dung: lam business MVP truoc, chot DB truoc UI, `Application` la trung tam, AI la lop them sau, HR la nguoi quyet dinh cuoi cung.

## Diem Manh

1. Scope MVP ro rang, khong bi bien thanh full ATS.
2. Stack hop ly cho project ca nhan: Next.js full-stack + Prisma + PostgreSQL.
3. Co abstraction cho queue, file storage, AI provider nen khong bi khoa kien truc.
4. Quyet dinh `Application` la central entity la dung nghiep vu.
5. `AiEvaluation` luu history + `Application.currentScore` snapshot la thiet ke tot cho ranking.
6. Co security mindset cho CV/PII: private storage, authenticated endpoint, no public CV URL.
7. Co state machine va rule system-vs-HR status, giup code sau nay it loan.
8. Co ADR log, rat tot cho project dua vao CV/case study.

## Can Chinh Truoc Khi Code

### 1. Mermaid ERD relationship `AI_EVALUATION -> HR_DECISION` dang nguoc

Trong ERD hien tai:

```text
AI_EVALUATION o|--o{ HR_DECISION : "duoc tham chieu"
```

Nhung neu `HrDecision.aiEvaluationId` la nullable FK, thi relationship nen hieu la:

```text
AI_EVALUATION ||--o{ HR_DECISION : "referenced by"
```

Hoac:

```text
HR_DECISION }o--o| AI_EVALUATION : "based on"
```

Khong anh huong code neu Prisma lam dung, nhung nen sua diagram de tranh nham.

### 2. Upload flow can tao Application truoc ResumeFile hay nguoc lai?

Sequence hien tai ghi:

```text
saveResumeFile -> create ResumeFile -> upsert Candidate -> create Application
```

Nhung DB design lai noi `ResumeFile.applicationId` required va unique. Vay can co `Application` truoc moi tao duoc `ResumeFile`.

Nen sua flow thanh:

```text
save file
parse/extract email if possible, or create temporary Candidate
upsert/create Candidate
create Application
create ResumeFile linked to Application
enqueue parse
```

Neu chua parse duoc ten/email luc upload, tao Candidate tam:

```text
fullName = "Unknown Candidate"
email = null
```

Sau parse thi update Candidate.

### 3. `Application.status` dang tron process status va HR decision

Design co ghi ro system dat `UPLOADED/PARSED/SCREENED`, HR dat `SHORTLISTED/INTERVIEW/REJECTED/HOLD`. Dung cho MVP, nhung ve lau dai co nguy co nham lan.

De MVP van gon, chap nhan dung chung `Application.status`, nhung nen viet comment trong Prisma/service:

```text
Application.status is a workflow state, not the final hiring decision.
The detailed HR decision history is stored in HrDecision.
```

Neu muon sach hon ngay tu dau, co the tach:

```text
processingStatus: UPLOADED | PARSED | SCREENED
pipelineStatus: NEW | SHORTLISTED | INTERVIEW | REJECTED | HOLD
```

Nhung voi project ca nhan, dung chung status la ok neu service validate tot.

### 4. `HrDecision` nen co "current decision" hay history?

Design noi Application co nhieu HrDecision. Tot cho audit, nhung UI can biet decision hien tai.

Co 2 cach:

Option A, don gian:

- Query HrDecision moi nhat theo `createdAt DESC`.
- Khong them field.

Option B, ro hon:

- Them `Application.currentDecision`.
- Khi tao HrDecision moi, update snapshot tren Application.

Khuyen nghi MVP:

- Dung Option A luc dau.
- Neu table ranking can filter nhanh theo decision thi them `Application.currentDecision` sau.

### 5. Auth.js credentials can luu y password hashing

Design chon credentials. Nen ghi ro:

- password hash bang `bcrypt` hoac `argon2`
- khong luu plain password
- seed user demo co password hash

Day la diem nho nhung quan trong.

### 6. File storage local can co duong dan private ro

Nen quy uoc:

```text
storage/resumes/
```

Khong nam trong:

```text
public/
```

DB luu storage key/path noi bo, khong luu public URL.

## Nen Them Vao Schema

Neu Copilot sinh Prisma schema, nen dam bao co cac diem nay:

### Application

- `jobId`
- `candidateId`
- `status`
- `currentScore`
- `currentRecommendation`
- `source`
- timestamps
- indexes:
  - `[jobId, status]`
  - `[jobId, currentScore(sort: Desc)]`
  - `[jobId, currentRecommendation]`
  - `[candidateId]`

### AiEvaluation

- `status`
- `isCurrent`
- `errorMessage`
- `promptVersion`
- `schemaVersion`
- `inputHash`
- `rawResultJson`
- index `[applicationId, isCurrent]`
- optional unique later: `[applicationId, promptVersion, inputHash]`

### Candidate

- `email String? @unique`
- allow null email

### ResumeFile

- `applicationId String @unique`
- `storageKey` or `filePath` nen tot hon `fileUrl` cho MVP private storage
- `fileName`, `fileType`, `fileSize`
- `parsedText`
- `parseStatus`
- `parseError`

## Go / No-Go

Go cho Phase 1.

Truoc khi generate Prisma schema, nen sua/ghi chu 3 diem:

1. Flow tao `Application` truoc khi tao `ResumeFile`.
2. Diagram quan he `HrDecision` - `AiEvaluation`.
3. Quyet dinh co tach `Application.status` thanh 2 field hay tam dung chung.

Khuyen nghi cuoi:

Bat dau code voi thiet ke hien tai, nhung dung service layer nghiem tuc. Dung de UI goi Prisma truc tiep cho cac hanh dong nhu transition status, set current evaluation, HR decision, upload resume.

