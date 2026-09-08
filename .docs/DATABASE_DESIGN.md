# Database Design Draft

## 1. Core Entities

Core entities:

- User
- Job
- Candidate
- Application
- ResumeFile
- AiEvaluation
- HrDecision
- RecruiterNote

Entity quan trong nhat la `Application`.

`Application` dai dien cho mot CV ung tuyen vao mot Job cu the. Trong MVP, moi
Application tao mot Candidate snapshot rieng de giu dung thong tin cua CV do.

Khong luu score truc tiep trong `Candidate`, vi mot ung vien co the phu hop voi Job A nhung khong phu hop voi Job B.

## 2. Entity Relationships

Quan he chinh:

- Mot User tao nhieu Job.
- Mot Job co nhieu Application.
- Moi Candidate snapshot thuoc mot Application trong luong upload MVP.
- Mot Application thuoc ve mot Job.
- Mot Application thuoc ve mot Candidate.
- Mot Application co mot ResumeFile.
- Mot Application co nhieu AiEvaluation.
- Mot Application co nhieu RecruiterNote.
- Mot Application co nhieu HrDecision hoac mot decision hien tai.
- Mot User upload nhieu ResumeFile.
- Mot User viet nhieu RecruiterNote.
- Mot User tao nhieu HrDecision.

## 3. Tables

### User

Fields:

- id
- name
- email
- passwordHash
- role: ADMIN | RECRUITER
- createdAt
- updatedAt

### Job

Fields:

- id
- title
- department
- level: INTERN | FRESHER | JUNIOR | MIDDLE | SENIOR
- description
- requiredSkills: JSON
- niceToHaveSkills: JSON
- minYearsExperience
- status: OPEN | CLOSED
- createdById
- createdAt
- updatedAt

### Candidate

Fields:

- id
- fullName
- email
- phone
- location
- linkedinUrl
- githubUrl
- portfolioUrl
- createdAt
- updatedAt

`email` va `phone` khong unique. Mot nguoi co the nop nhieu CV voi noi dung khac
nhau; he thong khong tu dong merge Candidate chi dua tren thong tin lien he.

### Application

Fields:

- id
- jobId
- candidateId
- status: UPLOADED | PARSED | SCREENED | SHORTLISTED | INTERVIEW | REJECTED | HOLD
- source
- currentScore
- currentRecommendation: STRONG_FIT | POTENTIAL_FIT | NOT_FIT | UNKNOWN
- createdAt
- updatedAt

`Application` la bang trung tam.

`currentScore` va `currentRecommendation` dung de query/sort nhanh. Lich su danh gia chi tiet nam trong `AiEvaluation`.

### ResumeFile

Fields:

- id
- applicationId
- fileName
- fileUrl
- fileType
- fileSize
- parsedText
- parseStatus: PENDING | SUCCESS | FAILED
- parseError
- uploadedById
- createdAt
- updatedAt

### AiEvaluation

Fields:

- id
- applicationId
- model
- score
- recommendation: STRONG_FIT | POTENTIAL_FIT | NOT_FIT
- summary
- matchedSkills: JSON
- missingSkills: JSON
- strengths: JSON
- weaknesses: JSON
- experienceLevel
- interviewQuestions: JSON
- reasoning
- rawResultJson: JSON
- createdAt

### HrDecision

Fields:

- id
- applicationId
- decision: SHORTLIST | INTERVIEW | REJECT | HOLD
- reason
- aiWasHelpful
- aiAccuracyRating
- decidedById
- createdAt

### RecruiterNote

Fields:

- id
- applicationId
- authorId
- content
- createdAt
- updatedAt

## 4. Enums

```text
UserRole:
- ADMIN
- RECRUITER

JobLevel:
- INTERN
- FRESHER
- JUNIOR
- MIDDLE
- SENIOR

JobStatus:
- OPEN
- CLOSED

ApplicationStatus:
- UPLOADED
- PARSED
- SCREENED
- SHORTLISTED
- INTERVIEW
- REJECTED
- HOLD

ParseStatus:
- PENDING
- SUCCESS
- FAILED

FitRecommendation:
- STRONG_FIT
- POTENTIAL_FIT
- NOT_FIT
- UNKNOWN

HrDecisionType:
- SHORTLIST
- INTERVIEW
- REJECT
- HOLD
```

## 5. JSON Fields

Nen dung JSON/JSONB cho cac field co cau truc linh hoat:

- Job.requiredSkills
- Job.niceToHaveSkills
- AiEvaluation.matchedSkills
- AiEvaluation.missingSkills
- AiEvaluation.strengths
- AiEvaluation.weaknesses
- AiEvaluation.interviewQuestions
- AiEvaluation.rawResultJson

Example `matchedSkills`:

```json
[
  {
    "skill": "React",
    "evidence": "Built a dashboard project using React and TypeScript"
  },
  {
    "skill": "PostgreSQL",
    "evidence": "Designed database schema for a booking system"
  }
]
```

## 6. AI Evaluation Output Shape

AI nen tra ve structured JSON:

```json
{
  "candidateInfo": {
    "fullName": "",
    "email": "",
    "phone": "",
    "location": ""
  },
  "summary": "",
  "score": 0,
  "recommendation": "STRONG_FIT",
  "matchedSkills": [
    {
      "skill": "",
      "evidence": ""
    }
  ],
  "missingSkills": [
    {
      "skill": "",
      "importance": "required"
    }
  ],
  "strengths": [
    {
      "title": "",
      "detail": ""
    }
  ],
  "weaknesses": [
    {
      "title": "",
      "detail": ""
    }
  ],
  "experienceLevel": "",
  "reasoning": "",
  "interviewQuestions": [
    {
      "question": "",
      "purpose": ""
    }
  ]
}
```

## 7. Phase Later Tables

Co the de phase sau:

- Department
- Company
- InterviewSchedule
- EmailNotification
- AuditLog
- CandidateTag
- KnowledgeBase
- AiPromptVersion
- AiFeedbackDataset

## 8. Risks To Avoid

1. Khong luu `score` trong `Candidate`.
2. Khong claim MVP la "train lai AI".
3. Khong luu ket qua AI chi bang plain text.
4. Khong xay full ATS qua som.
5. Khong de AI tu dong ra quyet dinh cuoi cung thay HR.
