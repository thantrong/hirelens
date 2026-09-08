import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// P2.2: Chi cac domain error DA BIET moi duoc tra message cho client.
// Unknown error (Prisma/filesystem/internal) -> log o server, client chi nhan
// "Internal server error". Khong de lo chi tiet noi bo.
const KNOWN_STATUS_BY_PREFIX: Array<[string, number]> = [
  // 400 - invalid input
  ["RESUME_REQUIRED", 400],
  ["JOB_ID_REQUIRED", 400],
  ["GMAIL_NOT_CONFIGURED", 400],
  ["GMAIL_MAILBOX_NOT_CONFIGURED", 400],
  ["GMAIL_OAUTH_FAILED", 502],
  ["GMAIL_PROVIDER_FAILED", 502],
  ["GMAIL_PROVIDER_UNAVAILABLE", 503],
  ["GMAIL_RATE_LIMITED", 503],
  // 403 - authorization
  ["FORBIDDEN", 403],
  // 404 - not found
  ["APP_NOT_FOUND", 404],
  ["INBOUND_EMAIL_NOT_FOUND", 404],
  ["JOB_NOT_FOUND", 404],
  ["RESUME_NOT_FOUND", 404],
  // 409 - conflict (trang thai dong / thao tac khong con hop le)
  ["JOB_CLOSED", 409],
  ["PARSE_NOT_ALLOWED", 409],
  ["EVALUATION_NOT_CURRENT", 409],
  ["EVALUATION_ON_HR_DECISION", 409],
  ["PATCH_NOT_REVIEWABLE", 409],
  ["INBOUND_ALREADY_", 409],
  // 422 - unprocessable (nghiep vu / input khong hop le)
  ["INVALID_TRANSITION", 422],
  ["UNSUPPORTED_FILE_TYPE", 422],
  ["FILE_TOO_LARGE", 422],
  ["NO_VALID_ATTACHMENTS", 422],
  ["INBOUND_EMAIL_UNMATCHED", 422],
  ["CONTENT_REQUIRED", 422],
  ["EVALUATION_NOT_FOR_APPLICATION", 422],
  ["EVALUATION_NOT_FOUND", 404],
  ["PATCH_NOT_FOUND", 404],
  ["PATCH_DATA_INVALID", 422],
  ["FILE_TYPE_MISMATCH", 422],
  ["EMPTY_FILE", 400],
  ["_REQUIRED", 422],
  // Phase 5.5 - outbound recruitment email
  ["EMAIL_NOT_ALLOWED_FOR_STATUS", 422],
  ["EMAIL_TEMPLATE_NOT_FOUND", 404],
  ["EMAIL_SENDER_UNCONFIGURED", 422],
  ["EMAIL_SENDER_INVALID", 422],
  ["EMAIL_CONFIRMATION_REQUIRED", 400],
  ["OUTBOUND_EMAIL_NOT_FOUND", 404],
  ["OUTBOUND_NOT_CONFIGURED", 503],
  ["OUTBOUND_PROVIDER_FAILED", 502],
  ["OUTBOUND_ALREADY_FAILED", 409],
  // Phase 5 - in-app system settings (ADMIN)
  ["SECRETS_KEY_UNAVAILABLE", 503],
  // Phase 7 - nhap nhanh JD co san
  ["JD_TEXT_TOO_SHORT", 400],
  ["JD_TEXT_TOO_LARGE", 422],
  ["JD_TEXT_REQUIRED", 400],
  ["JD_FILE_REQUIRED", 400],
  ["JD_FILE_UNREADABLE", 422],
  ["JD_FILE_NEEDS_VISION", 422],
  ["JD_OCR_FAILED", 502],
  ["JD_PARSE_FAILED", 502],
  // Phase 7 - retry mail that bai
  ["OUTBOUND_EMAIL_NOT_FOUND", 404],
  ["OUTBOUND_ALREADY_SENT", 409],
  ["OUTBOUND_DELIVERY_UNCERTAIN", 409],
  ["OUTBOUND_ALREADY_RETRYING", 409],
];

function knownErrorStatus(message: string): number | null {
  for (const [prefix, status] of KNOWN_STATUS_BY_PREFIX) {
    if (message.startsWith(prefix)) return status;
  }
  return null;
}

// Thong bao than thien cho nguoi dung khong chuyen ky thuat. Chi ap dung cho
// cac ma cau hinh/tich hop; cac ma nghiep vu khac giu nguyen code de UI xu ly.
const FRIENDLY_MESSAGES: Record<string, string> = {
  GMAIL_NOT_CONFIGURED:
    "Chưa kết nối Gmail. Vui lòng vào trang Cấu hình để nhập thông tin OAuth Gmail.",
  GMAIL_MAILBOX_NOT_CONFIGURED:
    "Chưa có địa chỉ hộp thư nhận CV. Vui lòng vào trang Cấu hình để nhập hộp thư Gmail.",
  OUTBOUND_NOT_CONFIGURED:
    "Chưa kết nối Gmail để gửi thư. Vui lòng vào trang Cấu hình để nhập thông tin OAuth Gmail.",
  EMAIL_SENDER_UNCONFIGURED:
    "Chưa có địa chỉ người gửi. Vui lòng vào trang Cấu hình để nhập email người gửi.",
  SECRETS_KEY_UNAVAILABLE:
    "Máy chủ chưa có khóa bảo mật để lưu cấu hình. Vui lòng liên hệ quản trị viên.",
};

function friendlyMessage(message: string): string {
  return FRIENDLY_MESSAGES[message] ?? message;
}

export function handleServiceError(e: unknown) {
  if (e instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid input", issues: e.issues },
      { status: 400 },
    );
  }
  const message = e instanceof Error ? e.message : "";
  const status = knownErrorStatus(message);
  if (status !== null) {
    return NextResponse.json({ error: friendlyMessage(message) }, { status });
  }
  // Unknown error: log server-side, khong lo message noi bo
  console.error("[handleServiceError] Unhandled error:", e);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
