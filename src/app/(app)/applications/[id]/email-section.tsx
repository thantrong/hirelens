"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Mail, Send, X, CheckCircle2 } from "lucide-react";

type EmailTemplateType = "INTERVIEW_INVITATION" | "REJECTION_THANK_YOU";
type OutboundEmailStatus = "QUEUED" | "SENDING" | "SENT" | "FAILED";

export interface EmailHistoryItem {
  id: string;
  templateType: EmailTemplateType;
  templateVersion: number;
  recipient: string;
  sender: string;
  subject: string;
  status: OutboundEmailStatus;
  providerMessageId: string | null;
  lastError: string | null;
  sentAt: string | null;
  failedAt: string | null;
  confirmedAt: string;
  attempts: number;
}

interface PreviewData {
  type: EmailTemplateType;
  templateName: string;
  templateVersion: number;
  recipient: string;
  sender: string | null;
  subject: string;
  body: string;
}

const TYPE_LABELS: Record<EmailTemplateType, string> = {
  INTERVIEW_INVITATION: "Thư mời phỏng vấn",
  REJECTION_THANK_YOU: "Thư cảm ơn & thông báo kết quả",
};

const STATUS_META: Record<
  OutboundEmailStatus,
  { label: string; variant: "secondary" | "info" | "success" | "danger" | "warning" | "outline" }
> = {
  QUEUED: { label: "Đang chờ gửi", variant: "secondary" },
  SENDING: { label: "Đang gửi", variant: "warning" },
  SENT: { label: "Đã gửi", variant: "success" },
  FAILED: { label: "Gửi thất bại", variant: "danger" },
};

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("vi-VN") : "";

function isKnownError(status: number): string | null {
  // 422 = EMAIL_NOT_ALLOWED_FOR_STATUS / CANDIDATE_EMAIL_REQUIRED / EMAIL_SENDER_UNCONFIGURED
  if (status === 422) return "Không thể gửi email với trạng thái hiện tại của hồ sơ.";
  if (status === 400) return "Yêu cầu xác nhận chưa hoàn tất. Vui lòng bấm nút “Xác nhận & gửi”.";
  if (status === 401) return "Bạn chưa đăng nhập.";
  if (status === 404) return "Không tìm thấy hồ sơ.";
  return null;
}

export function EmailSection({
  appId,
  templateType,
  candidateEmail,
  history,
}: {
  appId: string;
  templateType: EmailTemplateType | null;
  candidateEmail: string | null;
  history: EmailHistoryItem[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "confirming">("idle");
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const existing = templateType
    ? history.find((item) => item.templateType === templateType)
    : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    if (open) {
      window.addEventListener("keydown", onKey);
      closeButtonRef.current?.focus();
    }
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  async function loadPreview() {
    if (!templateType) return;
    setPhase("loading");
    setError(null);
    setNotices([]);
    try {
      const response = await fetch(`/api/applications/${appId}/email/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: templateType }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        preview?: PreviewData;
        error?: string;
      };
      if (!response.ok) {
        setError(
          isKnownError(response.status) ?? body.error ?? "Không thể xem trước email.",
        );
        setOpen(true);
        return;
      }
      if (!body.preview) {
        setError("Không thể xem trước email.");
        setOpen(true);
        return;
      }
      setPreview(body.preview);
      setOpen(true);
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
      setOpen(true);
    } finally {
      setPhase("idle");
    }
  }

  async function confirm() {
    if (!preview || !templateType) return;
    setPhase("confirming");
    setError(null);
    try {
      const response = await fetch(`/api/applications/${appId}/email/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: templateType, confirmed: true }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(
          isKnownError(response.status) ?? body.error ?? "Không thể xác nhận gửi email.",
        );
        return;
      }
      setOpen(false);
      setPreview(null);
      setNotices(["Email đã được xếp vào hàng đợi để gửi."]);
      router.refresh();
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setPhase("idle");
    }
  }

  const title = templateType ? TYPE_LABELS[templateType] : "email tuyển dụng";

  return (
    <div className="space-y-3">
      {notices.map((notice) => (
        <p
          key={notice}
          className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          aria-live="polite"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          {notice}
        </p>
      ))}

      {templateType && !existing && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Mail className="size-4 shrink-0" />
            Gửi {title.toLowerCase()} cho ứng viên. Email chỉ được gửi sau khi bạn
            xem trước và xác nhận rõ ràng.
          </p>
          {!candidateEmail && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Ứng viên chưa có email. Hãy cập nhật email trong phần “Thông tin ứng
              viên” trước khi gửi.
            </p>
          )}
          <Button size="sm" onClick={loadPreview} disabled={!candidateEmail || phase === "loading"}>
            {phase === "loading" ? "Đang tạo bản xem trước..." : "Xem trước email"}
          </Button>
        </div>
      )}

      {existing && (
        <p className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Mail className="size-4 shrink-0" />
          {title} đã được xác nhận cho hồ sơ này.
          {existing.status === "SENT" && " Không gửi lại (tính năng gửi lại thủ công chưa có)."}
        </p>
      )}

      {history.length > 0 && (
        <ul className="space-y-3">
          {history.map((item) => (
            <li
              key={item.id}
              className="rounded-md border border-border bg-muted/40 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="outline">
                  {TYPE_LABELS[item.templateType]} (v{item.templateVersion})
                </Badge>
                <Badge variant={STATUS_META[item.status].variant}>
                  {STATUS_META[item.status].label}
                </Badge>
              </div>
              <p className="mt-2 text-sm font-medium">{item.subject}</p>
              <p className="mt-1 break-all text-xs text-muted-foreground">
                Đến: {item.recipient} · Từ: {item.sender}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {item.status === "SENT" && item.sentAt
                  ? `Đã gửi lúc ${fmt(item.sentAt)}`
                  : item.status === "FAILED" && item.failedAt
                    ? `Thất bại lúc ${fmt(item.failedAt)}`
                    : `Xác nhận lúc ${fmt(item.confirmedAt)}`}
                {item.attempts > 0 ? ` · ${item.attempts} lần thử` : ""}
                {item.providerMessageId ? ` · Mã tin: ${item.providerMessageId}` : ""}
              </p>
              {item.status === "FAILED" && item.lastError && (
                <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">
                  {item.lastError}
                </p>
              )}
              {item.status === "QUEUED" && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Email sẽ được gửi qua hàng đợi nền (durable queue).
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Xem trước ${title}`}
            className="w-full max-w-2xl rounded-lg border border-border bg-card p-6 text-foreground shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold">Xem trước {title.toLowerCase()}</h3>
                <p className="text-sm text-muted-foreground">
                  {preview?.templateName} · v{preview?.templateVersion}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Đóng"
                onClick={() => setOpen(false)}
                className={buttonVariants({ variant: "ghost", size: "sm", className: "shrink-0" })}
              >
                <X className="size-4" />
              </button>
            </div>

            {preview && (
              <div className="mt-4 space-y-4">
                <div className="rounded-md border border-border p-3 text-sm">
                  <p className="break-all text-muted-foreground">
                    <span className="font-medium text-foreground">Đến:</span> {preview.recipient}
                  </p>
                  <p className="mt-1 break-all text-muted-foreground">
                    <span className="font-medium text-foreground">Từ:</span>{" "}
                    {preview.sender ?? "Chưa cấu hình nguời gửi"}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    <span className="font-medium text-foreground">Chủ đề:</span> {preview.subject}
                  </p>
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-4">
                  <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">
                    {preview.body}
                  </pre>
                </div>

                {!preview.sender && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    Chưa cấu hình địa chỉ người gửi. Vui lòng vào trang{" "}
                    <a href="/settings" className="font-medium underline">
                      Cấu hình
                    </a>{" "}
                    để nhập email người gửi trước khi gửi thư.
                  </p>
                )}

                {error && (
                  <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                    Hủy
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={confirm}
                    disabled={!preview.sender || phase === "confirming"}
                  >
                    <Send className="size-4" />
                    {phase === "confirming" ? "Đang xác nhận..." : "Xác nhận & gửi"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
