# Phase 5 Integration Review

Review sau khi ghép dashboard, durable queue, Gmail inbound và outbound email.

## Kết luận

Phase 5 đã đủ hình dạng của một ATS demo vận hành: HR thấy số hồ sơ mới và các
nhóm xử lý, CV tải lên/Gmail đi qua cùng pipeline parse -> AI, và email tuyển dụng
chỉ được xếp gửi sau khi HR xem trước rồi xác nhận. AI không tự quyết định hoặc tự
gửi email cho ứng viên.

## Lỗi tích hợp đã sửa

1. **Evaluation bị treo sau worker crash**
   - PENDING quá thời gian lock được đánh dấu FAILED và lần chạy phục hồi tạo
     evaluation mới.
   - Kết quả `RUNNING` không còn làm queue job kết thúc nhầm; job chờ theo thời
     gian lock rồi thử lại.

2. **Email Gmail đã match nhưng enqueue lỗi bị biến mất khỏi inbox**
   - View `Chưa phân loại` luôn bao gồm `processingStatus=UNMATCHED`, kể cả khi
     matchStatus đã là MATCHED, để HR có thể gán lại.

3. **Hai worker tạo trùng Application từ một attachment**
   - Attachment được claim bằng conditional update trong transaction; chỉ worker
     claim thành công mới được tạo Candidate/Application/ResumeFile.

4. **Xóa Application làm mất file nguồn Gmail**
   - Không xóa file vật lý nếu `EmailAttachment` vẫn tham chiếu storage key đó.

5. **Nguy cơ gửi email trùng sau worker crash**
   - OutboundEmail còn ở SENDING được chuyển thành lỗi
     `OUTBOUND_DELIVERY_UNCERTAIN` để HR/ops đối soát, không tự gửi lại.

6. **Kiểm tra email và header**
   - Candidate/sender phải có định dạng email hợp lệ.
   - Subject loại CR/LF trước khi tạo RFC message để chặn header injection.

7. **Lịch sử email bị ẩn khi status đổi**
   - Lịch sử vẫn hiển thị kể cả khi trạng thái hiện tại không cho tạo email mới.

## Phần còn lại sau demo

- Gmail intake hiện polling tối đa 100 thư trong 30 ngày, chưa dùng History API
  và pagination.
- Inbox UI giới hạn 100 dòng, chưa có pagination.
- Production cần worker/cron riêng; local drain chỉ phù hợp demo.
- CV vẫn nằm trên private local disk; triển khai nhiều instance cần S3/R2 và
  retention policy.
- Outbound `DELIVERY_UNCERTAIN` cần màn hình đối soát hoặc kiểm tra Gmail Sent
  trước khi cho phép HR gửi lại.
- Cần scheduler tự đồng bộ Gmail thay cho nút bấm thủ công.

## Nguyên tắc nghiệp vụ giữ nguyên

- `Application.status`, parse status, AI status, queue status và email delivery
  status là các khái niệm riêng.
- SCREENED hoặc khuyến nghị AI không bao giờ kích hoạt email.
- Interview mail chỉ khi Application=INTERVIEW; rejection mail chỉ khi
  Application=REJECTED.
- Preview không ghi DB; confirm ghi snapshot và queue job trong cùng transaction.
- HR là người quyết định cuối cùng.
