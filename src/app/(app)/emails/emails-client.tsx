"use client";

// Bang danh sach mail da gui + modal xem noi dung day du. Nhan du lieu da
// serialize tu server page; khong goi API rieng (it tang, du nhanh).
import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { X, MailOpen, RotateCcw, LoaderCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";


export interface EmailRow {
  id: string;
  applicationId: string;
  recipient: string;
  sender: string;
  subject: string;
  body: string;
  status: string;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  failedAt: string | null;
  createdAt: string;
  candidateName: string;
  jobTitle: string;
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
  SENT: { label: "Đã gửi", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  FAILED: { label: "Thất bại", cls: "bg-red-50 text-red-700 border-red-200" },
  SENDING: { label: "Đang gửi", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  QUEUED: { label: "Hàng đợi", cls: "bg-muted text-muted-foreground border-border" },
};

export function statusMeta(s: string) {
  return STATUS_META[s] ?? { label: s, cls: "bg-muted text-muted-foreground border-border" };
}

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN");
}

export function EmailsClient({
  items,
  total,
  page,
  pageSize,
  status,
  q,
}: {
  items: EmailRow[];
  total: number;
  page: number;
  pageSize: number;
  status: string;
  q: string;
}) {
  const [active, setActive] = useState<EmailRow | null>(null);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const [retryError, setRetryError] = useState<string | null>(null);
  const router = useRouter();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const retry = useCallback(async (e: EmailRow) => {
    setRetryError(null);
    setRetrying((s) => {
      const n = new Set(s);
      n.add(e.id);
      return n;
    });
    try {
      const res = await fetch("/api/emails/" + e.id + "/retry", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setRetryError(friendlyRetryError(String(data.error ?? res.status)));
        return;
      }
      router.refresh();
    } catch {
      setRetryError("Không kết nối được máy chủ.");
    } finally {
      setRetrying((s) => {
        const n = new Set(s);
        n.delete(e.id);
        return n;
      });
    }
  }, [router]);

  const pageLink = (p: number) => {
    const sp = new URLSearchParams();
    if (status) sp.set("status", status);
    if (q) sp.set("q", q);
    sp.set("page", String(p));
    return `/emails?${sp.toString()}`;
  };

  return (
    <div className="space-y-4">
      {retryError && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {retryError}
        </p>
      )}
      <form className="flex flex-wrap items-center gap-2" action="/emails">
        {status && <input type="hidden" name="status" value={status} />}
        <Input
          name="q"
          defaultValue={q}
          placeholder="Tìm theo người nhận hoặc tiêu đề..."
          className="max-w-xs"
        />
        <Button type="submit" variant="outline" size="sm">Tìm</Button>
      </form>

      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">Thời gian</th>
              <th className="px-4 py-2.5 font-medium">Người nhận</th>
              <th className="px-4 py-2.5 font-medium">Tiêu đề</th>
              <th className="hidden px-4 py-2.5 font-medium md:table-cell">Hồ sơ</th>
              <th className="px-4 py-2.5 font-medium">Trạng thái</th>
              <th className="px-4 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {items.map((e) => {
              const meta = statusMeta(e.status);
              return (
                <tr key={e.id} className="border-t border-border hover:bg-muted/40">
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{fmt(e.sentAt ?? e.createdAt)}</td>
                  <td className="px-4 py-2.5 font-medium">{e.recipient}</td>
                  <td className="max-w-xs truncate px-4 py-2.5">{e.subject}</td>
                  <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">
                    {e.candidateName} · {e.jobTitle}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${meta.cls}`}>{meta.label}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {e.status === "FAILED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => retry(e)}
                          disabled={retrying.has(e.id)}
                          title="Gửi lại thư này"
                        >
                          {retrying.has(e.id) ? (
                            <LoaderCircle className="size-4 animate-spin" />
                          ) : (
                            <RotateCcw className="size-4" />
                          )}
                          Gửi lại
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setActive(e)}>
                        <MailOpen className="size-4" /> Xem
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  Chưa có email nào khớp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Trang {page}/{totalPages} · {total} mail</span>
          <div className="flex gap-2">
            {page > 1 && <LinkButton href={pageLink(page - 1)} variant="outline" size="sm">Trước</LinkButton>}
            {page < totalPages && <LinkButton href={pageLink(page + 1)} variant="outline" size="sm">Sau</LinkButton>}
          </div>
        </div>
      )}

      {active && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setActive(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-background shadow-lg" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="font-semibold leading-snug">{active.subject}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Đến: <span className="font-medium text-foreground">{active.recipient}</span> · Từ: {active.sender}
                </p>
                <p className="text-xs text-muted-foreground">
                  {fmt(active.sentAt ?? active.createdAt)} · {statusMeta(active.status).label}
                  {active.attempts > 1 ? ` · ${active.attempts} lần thử` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {active.status === "FAILED" && (
                  <Button
                    size="sm"
                    onClick={() => retry(active)}
                    disabled={retrying.has(active.id)}
                  >
                    {retrying.has(active.id) ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <RotateCcw className="size-4" />
                    )}
                    Gửi lại
                  </Button>
                )}
                <button onClick={() => setActive(null)} className="text-muted-foreground hover:text-foreground" aria-label="Đóng">
                  <X className="size-5" />
                </button>
              </div>
            </div>
            {active.lastError && (
              <p className="mx-5 mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                Lỗi: {active.lastError}
              </p>
            )}
            <div className="whitespace-pre-line px-5 py-4 text-sm leading-relaxed">{active.body}</div>
            <div className="border-t border-border px-5 py-3 text-sm">
              <LinkButton href={'/applications/' + active.applicationId} variant="ghost" size="sm" className="px-0">
                → Mở hồ sơ {active.candidateName}
              </LinkButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function friendlyRetryError(code: string): string {
  switch (code) {
    case "OUTBOUND_ALREADY_SENT":
      return "Thư này đã gửi thành công trước đó.";
    case "OUTBOUND_DELIVERY_UNCERTAIN":
      return "Thư đang gửi — không thể gửi lại tự động để tránh trùng. Vui lòng liên hệ quản trị.";
    case "OUTBOUND_ALREADY_RETRYING":
      return "Có người khác vừa gửi lại thư này — hãy tải lại trang.";
    case "OUTBOUND_EMAIL_NOT_FOUND":
      return "Không tìm thấy email này nữa.";
    case "OUTBOUND_NOT_CONFIGURED":
      return "Chưa kết nối Gmail. Vào Cấu hình để cấu hình OAuth.";
    default:
      return "Gửi lại thất bại (" + code + ")";
  }
}
