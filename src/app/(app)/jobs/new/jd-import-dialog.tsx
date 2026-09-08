"use client";

// Phase 7 - Nhap nhanh JD co san (tham khao mau "Dang tin sieu nhanh" cua
// Cho Tot): 2 tab "Dan van ban" / "Tu tep san co" (pdf, png, jpg). AI doc
// dong bo, tra draft -> luu sessionStorage -> dieu huong /jobs/new de dien
// san JobForm. HR xem sua roi luu nhu binh thuong (human-in-the-loop).
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, Upload } from "lucide-react";

export const JD_DRAFT_STORAGE_KEY = "hirelens-jd-draft";

export function JdImportDialog({ variant = "outline" }: { variant?: "primary" | "outline" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"paste" | "file">("paste");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function close() {
    setOpen(false);
    setError(null);
    setFileName(null);
    setText("");
  }

  function goEdit(draft: unknown) {
    try {
      sessionStorage.setItem(JD_DRAFT_STORAGE_KEY, JSON.stringify(draft));
      router.push("/jobs/new");
    } catch {
      setError("Trình duyệt chặn lưu tạm — hãy sao chép nội dung thủ công.");
      setPending(false);
    }
  }

  async function submit() {
    setPending(true);
    setError(null);
    try {
      let res: Response;
      if (tab === "paste") {
        res = await fetch("/api/jobs/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
      } else {
        const f = fileRef.current?.files?.[0];
        if (!f) {
          setError("Hãy chọn tệp JD (pdf, png, jpg).");
          setPending(false);
          return;
        }
        const fd = new FormData();
        fd.append("file", f);
        res = await fetch("/api/jobs/import", { method: "POST", body: fd });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(friendlyError(data.error));
        setPending(false);
        return;
      }
      goEdit(data.draft);
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
      setPending(false);
    }
  }

  if (!open) {
    return (
      <Button variant={variant} onClick={() => setOpen(true)}>
        <Sparkles className="size-4" /> Nhập JD nhanh
      </Button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl rounded-xl border border-border bg-background shadow-lg">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold">Nhập nhanh bằng JD có sẵn</h2>
          <button onClick={close} className="text-muted-foreground hover:text-foreground" aria-label="Đóng">
            ✕
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
            <button
              onClick={() => setTab("paste")}
              className={tab === "paste" ? "rounded-md bg-background px-3 py-2 text-sm font-medium shadow-sm" : "rounded-md px-3 py-2 text-sm text-muted-foreground"}
            >
              Sao chép và dán
            </button>
            <button
              onClick={() => setTab("file")}
              className={tab === "file" ? "rounded-md bg-background px-3 py-2 text-sm font-medium shadow-sm" : "rounded-md px-3 py-2 text-sm text-muted-foreground"}
            >
              Từ tệp sẵn có
            </button>
          </div>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}

          {tab === "paste" ? (
            <Textarea
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Dán toàn bộ nội dung mô tả công việc (JD) vào đây..."
            />
          ) : (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-amber-300 bg-amber-50/60 px-4 py-10 text-center">
              <Upload className="size-8 text-amber-500" />
              <span className="font-medium">Tải lên tệp mô tả công việc (JD) sẵn có</span>
              <span className="text-sm text-muted-foreground">Định dạng hỗ trợ: pdf, png, jpg — tối đa 10MB</span>
              <span className="mt-2 rounded-full border border-border bg-background px-4 py-1.5 text-sm">
                {fileName ?? "Chọn tệp"}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                className="hidden"
                onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
              />
            </label>
          )}

          <Button className="w-full" onClick={submit} disabled={pending || (tab === "paste" && text.trim().length < 30)}>
            {pending ? "Đang đọc JD bằng AI..." : "Tiếp tục"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function friendlyError(code: unknown): string {
  switch (code) {
    case "JD_TEXT_TOO_SHORT":
      return "Nội dung quá ngắn — dán đầy đủ JD (tối thiểu ~30 ký tự) nhé.";
    case "JD_TEXT_TOO_LARGE":
      return "Nội dung quá dài (tối đa 60.000 ký tự)." ;
    case "UNSUPPORTED_FILE_TYPE":
      return "Chỉ hỗ trợ tệp PDF, PNG hoặc JPG.";
    case "FILE_TOO_LARGE":
      return "Tệp vượt quá 10MB.";
    case "JD_FILE_NEEDS_VISION":
      return "Máy chủ AI hiện tại không hỗ trợ đọc ảnh/PDF scan — hãy dán văn bản thay thế.";
    case "JD_FILE_UNREADABLE":
      return "Không đọc được nội dung JD từ tệp — thử tệp rõ hơn hoặc dán văn bản.";
    case "JD_OCR_FAILED":
      return "AI không đọc được tệp — thử lại hoặc dán văn bản.";
    case "JD_PARSE_FAILED":
      return "AI trả về dữ liệu không hợp lệ — thử lại sau.";
    default:
      return "Không thể đọc JD. Vui lòng thử lại.";
  }
}
