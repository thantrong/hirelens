# Yêu cầu Zcode phản biện thiết kế Phase 5 HireLens

## Mục tiêu

Hãy đóng vai trò Software Architect và HR Operations reviewer. Đọc source code,
schema Prisma và các tài liệu hiện có của HireLens, sau đó phản biện kế hoạch mở
rộng bên dưới. Không sửa source code trong lượt review này.

Ghi kết quả vào:

`.docs/ZCODE_PHASE5_REVIEW_RESPONSE.md`

## Hệ thống hiện tại

HireLens đã có:

- Quản lý tin tuyển dụng, ứng viên và CV.
- Upload nhiều CV trong một lần.
- Parse PDF/DOCX theo layout.
- Tự động chạy parse và AI evaluation.
- AI chấm điểm, tóm tắt, đưa bằng chứng và đề xuất cập nhật thông tin.
- HR review, ghi chú, shortlist, phỏng vấn, từ chối và tạm hoãn.
- Bulk delete, reparse và reevaluate.
- Gemini API key pool và giới hạn quota.

## Kế hoạch Phase 5

### 5.1 Dashboard vận hành

- CV mới chưa được HR xem.
- CV đang parse hoặc AI đánh giá.
- CV sẵn sàng để HR duyệt.
- Hồ sơ lỗi cần xử lý lại.
- Phễu: tiếp nhận -> parse -> AI evaluation -> HR xem -> shortlist -> phỏng vấn.
- Lọc theo thời gian và vị trí tuyển dụng.
- Nhấn chỉ số để mở danh sách đã lọc.

Dự kiến thêm vào Application:

- `firstViewedAt`
- `lastViewedAt`
- `firstViewedById`

### 5.2 Nhận CV từ email

- Gmail API OAuth, không dùng mật khẩu email.
- Theo dõi mailbox hoặc label tuyển dụng.
- Lưu email nguồn và attachment.
- Chống trùng bằng Gmail message ID và file SHA-256.
- Nhận diện Job bằng alias, subject, tên file; AI chỉ là fallback.
- Email không xác định được Job vào hàng chờ phân loại.

Dự kiến thêm:

- `InboundEmail`
- `EmailAttachment`
- `IngestionRun`

### 5.3 Pipeline tự động

`RECEIVED -> DOWNLOADING -> PARSING -> EVALUATING -> READY_FOR_REVIEW`

- Queue có giới hạn concurrency và retry theo từng bước.
- Idempotency cho email, attachment, parse và evaluation.
- Một CV lỗi không làm dừng batch.
- Application status, parse status, AI status và ingestion status tách biệt.

### 5.4 HR review inbox

- Chưa xem, sẵn sàng duyệt, có lỗi.
- Xem nhanh điểm, tóm tắt, matched/missing requirements và bằng chứng.
- Bulk actions, saved filters và ghi chú nội bộ.
- AI chỉ khuyến nghị; HR quyết định cuối cùng.

### 5.5 Email tuyển dụng

- Template thư mời phỏng vấn và thư từ chối.
- AI có thể soạn bản nháp.
- HR bắt buộc xem trước và xác nhận trước khi gửi.
- Lưu trạng thái gửi, người gửi, thời gian, lỗi và retry.

Dự kiến thêm:

- `EmailTemplate`
- `OutboundEmail`
- `InterviewSchedule`

### Phase 6

- Recruitment funnel và conversion rate.
- Time-to-review và thời gian xử lý trung bình.
- Hiệu quả theo Job và nguồn ứng viên.
- Audit log, retention policy và xuất CSV.
- Cân nhắc `RecruitmentEvent` làm nguồn dữ liệu báo cáo.

## Câu hỏi cần Zcode trả lời

1. Những nghiệp vụ quan trọng nào còn thiếu hoặc đang hiểu sai?
2. Có nên lưu `firstViewedAt/lastViewedAt` trực tiếp trên Application hay dùng
   bảng view event riêng?
3. Trạng thái pipeline trên có bị trùng trách nhiệm giữa các entity không?
4. Schema email tối thiểu nên gồm những bảng và unique constraint nào?
5. Cơ chế idempotency và retry nào phù hợp cho 300-400 CV/ngày?
6. Dashboard nên lấy số liệu trực tiếp hay từ event/read model?
7. Khi nào nên dùng queue thật như BullMQ/Redis thay cho inline queue hiện tại?
8. Những rủi ro bảo mật, quyền riêng tư và gửi email sai cần chặn ở mức thiết kế?
9. Phần nào nên nằm trong MVP Phase 5 và phần nào nên trì hoãn?
10. Đề xuất thứ tự migration và triển khai để không làm hỏng dữ liệu hiện tại.

## Định dạng phản hồi mong muốn

1. Findings theo mức `P0`, `P1`, `P2`.
2. Kiến trúc đề xuất cuối cùng.
3. Schema hoặc ERD đề xuất.
4. Luồng xử lý và failure scenarios.
5. MVP scope rõ ràng.
6. Danh sách task theo thứ tự triển khai.
7. Những đề xuất trong kế hoạch hiện tại nên giữ, sửa hoặc loại bỏ.

