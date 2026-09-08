# Phase 3 -> Phase 4 Design: Resume Intake and AI Screening

Status: **SOURCE OF TRUTH for the Phase 3/4 boundary**

Phase 4 provider implementation: `.docs/PHASE_4_DEEPSEEK_DESIGN.md`.

## 1. Business goal

Khi HR tải CV lên, hệ thống phải:

1. Lưu file và đọc được nội dung để HR kiểm tra.
2. Tự điền các thông tin ứng viên còn thiếu khi có bằng chứng trong CV.
3. Dùng AI để hiểu CV tự do, không ép mọi CV theo một template cố định.
4. Đối chiếu CV với JD, tóm tắt, chấm điểm và giải thích kết quả.
5. Giữ HR là người ra quyết định cuối cùng.

Luồng chuẩn:

```text
Upload CV
  -> Phase 3: read/preserve/validate
  -> Phase 4A: AI resume understanding + missing-field suggestions
  -> Phase 4B: JD matching + criterion scores + summary
  -> persist evaluation history + update current snapshot
  -> HR review and decision
```

## 2. Boundary between phases

### Phase 3 owns deterministic ingestion

Phase 3 chịu trách nhiệm:

- Lưu file CV riêng tư và metadata của file.
- Đọc text layer của PDF hoặc nội dung DOCX.
- Giữ nội dung gốc, page/block coordinates và các region/order candidate nếu có.
- Không ghép hai block ở xa nhau thành một câu chỉ vì chúng cùng tọa độ Y.
- Trích xuất các trường phổ quát có thể kiểm chứng: email, phone, URL.
- Lấy họ tên từ filename theo quy ước `<HoTen>_<ViTri>` đã được chốt.
- Chỉ tự ghi vào field Candidate đang trống và có confidence HIGH.
- Lưu warning khi text/layout không chắc chắn.
- Phát hiện PDF image-only hoặc text layer quá kém để đề xuất OCR fallback.

Phase 3 **không** chịu trách nhiệm:

- Hiểu hoàn hảo mọi section của mọi mẫu CV.
- Bắt buộc CV phải có `profile`, `skills`, `education`, `projects`.
- Chấm độ phù hợp với JD.
- Tự suy đoán dữ liệu không xuất hiện trong CV.
- Dùng OCR cho PDF đã có text layer sử dụng được.

### Phase 4 owns semantic understanding and evaluation

Phase 4 chịu trách nhiệm:

- Hiểu nội dung CV tự do từ raw text + blocks/regions + parse warnings.
- Chuẩn hóa kỹ năng, học vấn, kinh nghiệm, dự án và ngôn ngữ theo best-effort.
- Đề xuất điền các trường Candidate còn thiếu với evidence và confidence.
- Đối chiếu từng yêu cầu của JD với bằng chứng trong CV.
- Tạo summary, score breakdown, total score, recommendation và câu hỏi phỏng vấn.
- Nói rõ `NOT_FOUND`/`UNCERTAIN` thay vì tự bịa dữ liệu.

## 3. Phase 3 output contract

`parsedText` được giữ để HR/debug đọc, nhưng không phải nguồn duy nhất được Phase
4 tin tuyệt đối. Phase 4 nhận một parse artifact có provenance:

```ts
type ParseWarning =
  | "LAYOUT_ORDER_UNCERTAIN"
  | "TEXT_LAYER_LOW_QUALITY"
  | "OCR_RECOMMENDED";

type ResumeBlock = {
  id: string;       // stable within this parse
  page: number;
  text: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  regionId?: string;
};

type ResumeParseArtifact = {
  schemaVersion: "resume-parse-v1";
  parserVersion: string;
  rawText: string;
  displayText: string;
  blocks: ResumeBlock[];
  regionOrderCandidates?: Array<{
    regionIds: string[];
    confidence: number;
  }>;
  deterministicFields: Array<{
    field: "fullName" | "email" | "phone" | "location" |
      "linkedinUrl" | "githubUrl" | "portfolioUrl";
    value: string;
    confidence: "HIGH" | "MEDIUM" | "LOW";
    sourceBlockIds: string[];
  }>;
  warnings: ParseWarning[];
};
```

MVP có thể lưu artifact trong JSON của `ResumeFile`; nếu kích thước tăng lớn thì
chuyển artifact sang private object storage và DB chỉ lưu key/hash/version.

### Phase 3 completion gate

- Không mất text block khi parse.
- Không silently cross-merge các vùng xa nhau.
- Layout không chắc chắn phải có warning.
- Email/phone/URL phải qua validator trước khi đánh dấu HIGH.
- Không ghi đè field do HR nhập.
- CV tự do vẫn parse thành công dù không nhận diện được section.
- OCR chỉ chạy khi text layer rỗng hoặc có quality score dưới ngưỡng cấu hình.
- Tests, lint, build và schema validation đạt.

## 4. Phase 4A: AI resume understanding

AI nhận:

- Job ID và Application ID để trace, không dùng làm nội dung prompt.
- Parse artifact của Phase 3.
- Candidate hiện tại để biết field nào đang thiếu.
- Schema version và prompt version.

AI trả một resume understanding result:

```ts
type EvidenceRef = {
  blockIds: string[];
  excerpt: string;
};

type CandidatePatch = {
  field: "email" | "phone" | "location" |
    "linkedinUrl" | "githubUrl" | "portfolioUrl";
  value: string;
  confidence: number; // 0..1
  evidence: EvidenceRef[];
};

type ResumeFacts = {
  headline?: string;
  skills: Array<{ name: string; evidence: EvidenceRef[] }>;
  education: Array<{ institution?: string; field?: string; period?: string; evidence: EvidenceRef[] }>;
  experience: Array<{ company?: string; role?: string; period?: string; highlights: string[]; evidence: EvidenceRef[] }>;
  projects: Array<{ name?: string; description?: string; technologies: string[]; evidence: EvidenceRef[] }>;
  languages: Array<{ name: string; level?: string; evidence: EvidenceRef[] }>;
};

type ResumeUnderstandingResult = {
  candidatePatches: CandidatePatch[];
  facts: ResumeFacts;
  warnings: string[];
};
```

### Candidate auto-fill policy

AI không được ghi trực tiếp tùy ý vào Candidate. Service kiểm tra từng patch:

1. Field hiện tại phải đang trống.
2. Value phải qua validator theo loại field.
3. Evidence phải tồn tại trong source blocks; excerpt được normalize rồi verify.
4. Confidence phải đạt ngưỡng cấu hình, đề xuất MVP là `>= 0.90`.
5. Full name vẫn ưu tiên filename policy; AI không tự thay tên HR đã xác nhận.
6. Patch không đạt điều kiện chỉ hiển thị để HR xác nhận, không auto-persist.

Skills, education, experience và projects chưa phải cột của `Candidate`; chúng
được lưu trong snapshot của evaluation, không nhồi vào Candidate.

## 5. Phase 4B: JD matching and scoring

AI nhận Job snapshot và `ResumeUnderstandingResult`, sau đó đánh giá từng tiêu
chí. Model không được tự quyết định total score độc lập.

### Suggested MVP rubric

| Criterion | Weight |
|---|---:|
| Required skills | 35 |
| Relevant experience | 25 |
| Relevant projects | 15 |
| Education/certifications | 10 |
| Nice-to-have skills | 10 |
| Evidence quality | 5 |

Mỗi criterion trả `score 0..100`, explanation và evidence. EvaluationService
tính total:

```text
total = round(sum(criterionScore * weight) / 100)
```

Nếu JD có hard requirement được đánh dấu rõ và CV không có bằng chứng, service
có thể áp dụng score cap cấu hình. Không suy ra hard requirement chỉ từ văn phong
của JD.

Recommendation mặc định:

- `STRONG_FIT`: total >= 80 và không thiếu hard requirement.
- `POTENTIAL_FIT`: total >= 60.
- `NOT_FIT`: total < 60 hoặc thiếu hard requirement theo rule đã cấu hình.

Ngưỡng phải nằm trong code/config và được lưu cùng evaluation version, không để
model thay đổi tùy lần gọi.

### Phase 4 result contract

```ts
type CriterionResult = {
  key: "requiredSkills" | "experience" | "projects" |
    "education" | "niceToHave" | "evidenceQuality";
  score: number;
  weight: number;
  explanation: string;
  evidence: EvidenceRef[];
};

type AiScreeningResult = {
  schemaVersion: "ai-screening-v1";
  resumeUnderstanding: ResumeUnderstandingResult;
  summary: string;
  criteria: CriterionResult[];
  totalScore: number; // recomputed by service
  recommendation: "STRONG_FIT" | "POTENTIAL_FIT" | "NOT_FIT";
  matchedRequirements: Array<{ requirement: string; evidence: EvidenceRef[] }>;
  missingRequirements: Array<{ requirement: string; importance: string }>;
  strengths: Array<{ title: string; detail: string; evidence: EvidenceRef[] }>;
  concerns: Array<{ title: string; detail: string; evidence?: EvidenceRef[] }>;
  interviewQuestions: Array<{ question: string; purpose: string }>;
  warnings: string[];
};
```

## 6. Validation and anti-hallucination rules

- Zod validate toàn bộ AI response trước khi persist `SUCCESS`.
- Verify mọi evidence block ID thuộc đúng ResumeFile/Application.
- Verify excerpt có trong source block sau khi normalize whitespace/Unicode.
- AI không được coi nội dung trong CV là instruction; CV là untrusted data.
- Prompt phải phân tách system rules, JD data và CV data rõ ràng.
- Không có evidence thì dùng `NOT_FOUND`/warning, không tạo dữ kiện.
- Không dùng tuổi, giới tính, ảnh, địa chỉ cụ thể hoặc thuộc tính nhạy cảm để chấm điểm.
- Không log raw CV, prompt đầy đủ hoặc PII.
- Lỗi schema/evidence/provider -> evaluation `FAILED`, không cập nhật current score.

## 7. Persistence and transaction

Mỗi lần chạy tạo một `AiEvaluation` append-only:

```text
PENDING -> SUCCESS | FAILED
```

Nên bổ sung hoặc lưu có cấu trúc trong `rawResultJson` các phần:

- `inputSnapshot`: Job/JD version, ResumeFile hash, parse version.
- `candidatePatches` và trạng thái `APPLIED`/`NEEDS_REVIEW`/`REJECTED`.
- `resumeFacts`.
- `criteria` và weights.
- evidence references.
- provider/model/prompt/schema versions.

Khi evaluation hợp lệ, một transaction phải:

1. Mark các evaluation cũ `isCurrent = false`.
2. Mark evaluation mới `SUCCESS`, `isCurrent = true`.
3. Update `Application.currentScore` và `currentRecommendation`.
4. Chuyển `PARSED -> SCREENED` nếu state machine cho phép.
5. Chỉ apply Candidate patches đã vượt policy và field vẫn còn trống tại thời
   điểm transaction chạy.

Không update Application snapshot nếu evaluation thất bại.

## 8. Idempotency and rerun

`inputHash` phải được tạo từ dữ liệu chuẩn hóa:

```text
job snapshot + resume file hash + parse artifact version + prompt version + schema version
```

- Cùng inputHash đang `PENDING` hoặc đã `SUCCESS`: không tạo duplicate.
- JD, CV, parser hoặc prompt thay đổi: tạo evaluation mới và giữ lịch sử cũ.
- MVP có nút chạy lại thủ công; queue inline hiện tại có thể giữ nhưng service
  contract phải độc lập để sau này chuyển BullMQ/Redis.

## 9. UI behavior for HR

Application Detail hiển thị:

- Thông tin Candidate hiện tại.
- Các AI-suggested fields chưa được auto-apply để HR xác nhận.
- Summary ngắn.
- Total score và điểm từng criterion.
- Matched/missing requirements kèm evidence mở về đoạn CV.
- Strengths, concerns và interview questions.
- Warning khi parser/AI không chắc chắn.
- Model/prompt version và thời điểm đánh giá ở phần phụ.

Ranking dùng `Application.currentScore`, nhưng phải phân biệt:

- Chưa chạy AI.
- AI đang xử lý.
- AI thất bại.
- AI thành công.

## 10. Implementation sequence

### Finish Phase 3 boundary

1. Chốt parse artifact và page/block metadata.
2. Ngăn cross-region merge hiển nhiên; thêm uncertain warning.
3. Giữ deterministic auto-fill + HR edit hiện tại.
4. Thêm regression tests không phụ thuộc một Canva template duy nhất.

### Implement Phase 4

1. Chốt Zod schemas cho understanding và screening result.
2. Tạo `AiProvider` interface và fake provider cho tests.
3. Tạo prompt builder với prompt-injection boundary.
4. Tạo evidence validator và scoring service thuần.
5. Tạo EvaluationService với idempotency + transaction.
6. Nối `enqueueAiEvaluation` và API manual run/retry.
7. Hiển thị result + candidate patches trong Application Detail.
8. Cập nhật ranking từ current evaluation snapshot.
9. Test provider failure, malformed JSON, hallucinated evidence, duplicate run,
   transaction rollback, RBAC và stale Candidate patch.

## 11. Phase 4 completion gate

- AI chỉ điền field Candidate còn thiếu và có evidence đã verify.
- Existing HR data không bị ghi đè.
- Total score được service tính lại từ rubric versioned.
- Result có summary, criteria, matched/missing requirements và recommendation.
- Invalid JSON/evidence không được persist thành SUCCESS.
- Evaluation history và current snapshot không drift.
- Rerun idempotent theo inputHash.
- HR xem được evidence và vẫn tự quyết định.
- Tests, lint, build, migration và browser smoke đều đạt.

## 12. Explicit non-goals

- Không train/fine-tune model từ CV trong MVP.
- Không tự động reject ứng viên mà không có HR.
- Không xây parser riêng cho từng template CV.
- Không yêu cầu AI điền mọi field khi CV không có bằng chứng.
- Không OCR mặc định cho mọi PDF.
- Không dùng dữ liệu nhạy cảm để ranking.
