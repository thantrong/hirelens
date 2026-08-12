# HireLens - Open Design Questions (Cần Làm Rõ Trước Khi Chốt Thiết Kế)

> File này liệt kê các vấn đề/câu hỏi thiết kế cần được giải thích rõ
> trước khi bắt đầu code Phase 1.
> Mục đích: dùng làm cơ sở thảo luận (với architecture review / Codex / team)
> và là checklist để chốt quyết định.

## 0. Tình Trạng Hiện Tại

- Dự án: **HireLens** - AI CV Screening & Candidate Tracker.
- Giai đoạn: **Phase 1 - Business MVP (chưa có AI)**, chưa có code, mới có tài liệu trong `.docs/`.
- Yêu cầu: hệ thống chạy được trước, AI screening thêm sau.

---

## 1. Scope & MVP

### Q1.1 - Danh giới "MVP" chính xác đến đâu?
- Tài liệu loại trừ: email, calendar, payment, multi-company, chatbot, train model.
- Cần xác nhận: có cho phép **xem dashboard tổng quan** (Admin) trong MVP hay không?
- Có tính năng nào đang nằm "mờ" giữa MVP và phase sau không?

### Q1.2 - Admin role có trong MVP không?
- `UserRole` đã thiết kế có `ADMIN | RECRUITER`.
- Nếu Admin chưa cần, nên để enum sẵn hay bỏ hẳn ở MVP?

### Q1.3 - Số lượng CV / Jobs kỳ vọng ở MVP?
- Ảnh hưởng trực tiếp tới: async processing, index, pagination, file storage.
- Ví dụ: MVP có cần xử lý hàng trăm CV/lần upload không?

---

## 2. Stack & Architecture

### Q2.1 - Chọn stack nào?
Các lựa chọn đang cân nhắc:

| Phương án | Mô tả | Ưu điểm | Nhược điểm |
|---|---|---|---|
| **A. Next.js full-stack** | API routes + FE + Prisma | 1 deploy, build nhanh, phù hợp solo | Couple UI/API, background job vụng về |
| **B. API riêng + FE riêng** | Backend (Fastify/NestJS) + frontend tách | Tách rõ, scale độc lập | Nhiều ops hơn |
| **C. Next.js + worker riêng** | Monolith + worker cho tác vụ nặng | CRUD nhanh + worker cho parse/AI | 2 process phải deploy |

**Quyết định cần chốt:** A, B, hay C? Vì sao?

### Q2.2 - Background job xử lý thế nào?
- Parse PDF/DOCX và gọi AI là tác vụ **chậm + async** - không thể chặn HTTP request.
- Lựa chọn: BullMQ + Redis, queue đơn giản + polling, hay chạy đồng bộ (chấp nhận chậm)?
- Redis có đáng thêm moving parts cho MVP không?

### Q2.3 - Auth dùng gì?
- NextAuth/Auth.js, custom JWT, hay khác?
- Có cần refresh token / role-based middleware ngay từ đầu không?

### Q2.4 - Ngôn ngữ/ORM?
- Giả định Prisma + PostgreSQL (đã nêu trong handoff). Cần xác nhận lại.
- Drizzle là phương án thay thế - có cân nhắc không?

---

## 3. Data Model & Database Design

### Q3.1 - Quy tắc "current evaluation" là gì?
- Một `Application` có nhiều `AiEvaluation`.
- "Bản đánh giá hiện tại" được xác định thế nào?
  - (a) Bản mới nhất thành công?
  - (b) Bản có score cao nhất?
  - (c) Bản HR đã xác nhận?
- Ai là **writer duy nhất** ghi `currentScore` / `currentRecommendation`? (tránh drift)

### Q3.2 - HrDecision có cần tham chiếu AiEvaluation không?
- Thiết kế hiện tại: `HrDecision` không có `aiEvaluationId`.
- Nếu HR quyết định dựa trên 1 bản đánh giá cụ thể, có nên thêm FK để audit rõ hơn?

### Q3.3 - Dedup Candidate theo gì?
- Cùng 1 người apply 2 Jobs → 1 `Candidate` + 2 `Application`.
- Unique constraint nào cho `Candidate`? (email nullable? email + phone?)
- Nếu không có unique, làm sao phát hiện trùng?

### Q3.4 - DB enum hay string + union type?
- Enum ở DB (Prisma) rất khó migrate khi thêm giá trị - đặc biệt `ApplicationStatus`, `FitRecommendation`.
- Đề xuất: **string column + TypeScript union** cho giá trị hay đổi; giữ DB enum cho `UserRole`.
- Đồng ý hay muốn giữ enum DB toàn bộ?

### Q3.5 - `parsedText` lưu đâu?
- CV text có thể vài trăm KB.
- Lưu thẳng trong `ResumeFile` (đơn giản) hay tách file riêng / storage?
- File gốc lưu local disk (MVP) hay S3 ngay?

### Q3.6 - Index cho ranking query?
- Đề xuất: index `(jobId, currentScore DESC)`, có thể partial index `WHERE currentRecommendation != 'UNKNOWN'`.
- Đủ hay cần thêm index nào khác?

### Q3.7 - JSON fields đã hợp lý chưa?
- `requiredSkills`, `niceToHaveSkills`, `matchedSkills`, `missingSkills`, `strengths`, `weaknesses`, `interviewQuestions`, `rawResultJson`.
- Có cần **schema versioning** cho các JSON này không (AI output hay đổi)?

---

## 4. State Machine

### Q4.1 - ApplicationStatus transition hợp lệ?
- Chuỗi đề xuất:
  `UPLOADED -> PARSED -> SCREENED -> {SHORTLISTED | INTERVIEW | REJECTED | HOLD}`
- Trạng thái nào do **hệ thống** đặt, trạng thái nào do **HR** đặt?
- Có cho phép quay lại trạng thái cũ (ví dụ HOLD -> SHORTLIST) không?
- Có cần audit log mỗi lần đổi status không?

### Q4.2 - Đóng Job (CLOSED) có chặn upload CV không?
- Khi `Job.status = CLOSED`, hệ thống chặn hay cho phép upload thêm?
- Khi Job đóng, candidate cũ vẫn xem/xử lý bình thường chứ?

---

## 5. AI Pipeline

### Q5.1 - Abstraction AiProvider
- Đề xuất interface `evaluate(job, resumeText) -> AiEvaluationResult` để swap provider.
- MVP nhắm provider nào? (OpenAI-compatible API, Anthropic, local...)
- Có cần lưu `promptVersion` cho reproducibility không?

### Q5.2 - Validate AI output
- Cần Zod/schema validation cho mọi AI output trước khi persist.
- Khi AI output fail (invalid JSON / thiếu field) thì xử lý thế nào?
  - Đánh dấu Application evaluation FAILED?
  - Retry bao nhiêu lần?
  - Fallback recommendation = UNKNOWN?

### Q5.3 - Idempotency
- Tránh chạy duplicate evaluation khi retry (network error, double submit) bằng cách nào?
- Có cần unique key trên AiEvaluation không?

---

## 6. Security & File Storage

### Q6.1 - CV là PII - bảo vệ thế nào?
- File CV phải serve qua **endpoint authenticated**, không đặt public static.
- Có cần kiểm soát ai được download CV của ai không? (HR chỉ xem CV của job mình tạo?)
- Có cần rate limit upload / giới hạn kích thước file không?

### Q6.2 - RBAC phạm vi đến đâu?
- RECRUITER có thấy Job/Application của RECRUITER khác không?
- Hay mỗi HR chỉ thấy dữ liệu của mình (scoping theo `createdById`)?

---

## 7. Non-Functional

### Q7.1 - Testing
- Business rules nên là pure function test không cần DB.
- Integration test với PostgreSQL (testcontainers / db thật)?
- MVP cần coverage mức nào?

### Q7.2 - Observability
- MVP có cần logging tập trung không?
- Cần track `aiWasHelpful` / `aiAccuracyRating` (đã có trong HrDecision) để đánh giá AI quality không?

### Q7.3 - Deployment
- Target deploy: local, Vercel, Railway, Docker?
- Có cần CI/CD ngay từ đầu không?

### Q7.4 - Single-tenant
- Thiết kế hiện tại single-tenant. Chấp nhận refactor lớn khi thêm Company/Department sau này?
- Hay cần chuẩn bị `tenantId`/`companyId` ngay từ đầu?

---

## 8. Các Vấn Đề Tôi (Architect) Đặc Biệt Muốn Làm Rõ

Đây là những điểm tôi thấy **rủi ro cao nhất** và cần câu trả lời rõ ràng nhất:

1. **Writer duy nhất của `currentScore`** - ai ghi, khi nào, làm sao không drift với `AiEvaluation`.
2. **Chuỗi state machine** - hệ thống đặt vs HR đặt, có audit không.
3. **Dedup Candidate** - unique constraint + quy tắc match.
4. **DB enum vs string union** - quyết định ngay để tránh đau đầu migrate.
5. **Async processing** - chọn cơ chế background job không quá nặng cho MVP.
6. **File storage + PII security** - làm đúng từ đầu, không phải retrofit.
7. **AI provider abstraction + output validation** - chuẩn bị sẵn trước khi AI vào.

---

## Cách Sử Dụng File Này

1. Trả lời từng câu hỏi, ghi đáp án quyết định ngay dưới mỗi câu (có thể dùng checkbox `- [x]`).
2. Sau khi chốt, dùng kết quả để:
   - Viết schema Prisma chính thức.
   - Viết README/ADR cho quyết định.
   - Gửi cho Codex / reviewer để đối chiếu.
3. Bất kỳ câu nào chưa trả lời = rủi ro còn mở, nên ghi nhận là `UNRESOLVED`.
