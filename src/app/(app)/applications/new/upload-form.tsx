"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  CheckCircle2,
  CircleAlert,
  FileText,
  Loader2,
  Upload,
  X,
  XCircle,
} from "lucide-react";

const MAX_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  // Phase 5.6: CV anh - he thong doc noi dung bang AI (can cau hinh AI Gemini)
  "image/jpeg",
  "image/png",
  "image/webp",
];
const MAX_FILES = 20;
const UPLOAD_STATUS_LABELS: Record<UploadState["status"], string> = {
  READY: "Sẵn sàng tải lên",
  UPLOADING: "Đang tải lên",
  SUCCESS: "Đã lưu, đang xử lý nền",
  PARTIAL: "Đã lưu nhưng có vấn đề xử lý",
  FAILED: "Xử lý thất bại",
};

type UploadState = {
  file: File;
  status:
    | "READY"
    | "UPLOADING"
    | "SUCCESS"
    | "PARTIAL"
    | "FAILED";
  error?: string;
};

export function UploadForm({
  jobs,
  initialJobId,
}: {
  jobs: Array<{ id: string; title: string }>;
  initialJobId?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function selectFiles(files: FileList | null) {
    setError(null);
    const selected = Array.from(files ?? []);
    if (selected.length > MAX_FILES) {
      setError(`Mỗi lần chỉ được chọn tối đa ${MAX_FILES} CV.`);
      setUploads([]);
      return;
    }
    const invalid = selected.find(
      (file) => !ALLOWED_TYPES.includes(file.type) || file.size > MAX_SIZE,
    );
    if (invalid) {
      setError(
        !ALLOWED_TYPES.includes(invalid.type)
          ? `${invalid.name}: chỉ chấp nhận PDF, DOCX hoặc ảnh (JPG/PNG/WebP).`
          : `${invalid.name}: file vượt quá 10MB.`,
      );
      setUploads([]);
      return;
    }
    setUploads(selected.map((file) => ({ file, status: "READY" })));
  }

  function removeFile(file: File) {
    setUploads((current) =>
      current.filter(
        (item) =>
          !(
            item.file.name === file.name &&
            item.file.size === file.size &&
            item.file.lastModified === file.lastModified
          ),
      ),
    );
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const sourceForm = new FormData(e.currentTarget);
    const pendingUploads = uploads.filter(
      (item) => item.status === "READY" || item.status === "FAILED",
    );
    if (pendingUploads.length === 0) {
      setError("Vui lòng chọn ít nhất một file CV.");
      return;
    }

    setPending(true);
    let failed = 0;
    let partial = 0;
    for (const item of pendingUploads) {
      setUploads((current) =>
        current.map((entry) =>
          entry.file === item.file
            ? { ...entry, status: "UPLOADING", error: undefined }
            : entry,
        ),
      );
      try {
        const requestForm = new FormData();
        for (const [key, value] of sourceForm.entries()) {
          if (key !== "resume") requestForm.append(key, value);
        }
        requestForm.append("resume", item.file);

        const res = await fetch("/api/applications", {
          method: "POST",
          body: requestForm,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "Không thể tải lên CV.");
        // Phase 5.2: upload tra ve ngay trang thai QUEUED (parse/eval chay
        // durably o background). Luu thanh cong + da co job id = SUCCESS.
        const pipelineComplete =
          data.application?.id && data.pipeline?.parse === "QUEUED";
        if (!pipelineComplete) partial += 1;
        setUploads((current) =>
          current.map((entry) =>
            entry.file === item.file
              ? pipelineComplete
                ? { ...entry, status: "SUCCESS" }
                : {
                    ...entry,
                    status: "PARTIAL",
                    error:
                      data.pipeline?.evaluationError ??
                      "Đã lưu CV nhưng pipeline chưa hoàn tất.",
                  }
              : entry,
          ),
        );
      } catch (uploadError) {
        failed += 1;
        const message =
          uploadError instanceof Error
            ? uploadError.message
            : "Không thể tải lên CV.";
        setUploads((current) =>
          current.map((entry) =>
            entry.file === item.file
              ? { ...entry, status: "FAILED", error: message }
              : entry,
          ),
        );
      }
    }

    setPending(false);
    if (failed === 0 && partial === 0) {
      router.push("/applications");
      router.refresh();
      return;
    }
    const messages = [];
    if (failed > 0) messages.push(`${failed} CV tải lên thất bại`);
    if (partial > 0) messages.push(`${partial} CV có AI chưa hoàn tất`);
    setError(`${messages.join("; ")}.`);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>CV ứng viên</CardTitle>
        <CardDescription>
          Mỗi CV tạo một hồ sơ riêng và được tự động quét thông tin ứng viên.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="jobId">Vị trí tuyển dụng *</Label>
            <Select id="jobId" name="jobId" required defaultValue={initialJobId ?? ""}>
              <option value="" disabled>
                Chọn vị trí...
              </option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
            {jobs.length === 0 && (
              <p className="text-xs text-amber-600">
                Chưa có tin tuyển dụng nào đang mở. Hãy tạo tin trước.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="resume">File CV *</Label>
            <label
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-primary/35 bg-primary/[0.035] p-8 text-center transition-colors hover:border-primary/60 hover:bg-primary/[0.06] focus-within:ring-2 focus-within:ring-ring"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                selectFiles(event.dataTransfer.files);
              }}
            >
              <Upload className="size-6 text-muted-foreground" />
              {uploads.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                  <FileText className="size-4" /> Đã chọn {uploads.length} CV
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">
                  Kéo thả hoặc bấm để chọn nhiều CV
                </span>
              )}
              <input
                id="resume"
                ref={fileInputRef}
                name="resume"
                type="file"
                multiple
                accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(e) => selectFiles(e.target.files)}
              />
            </label>
            {uploads.length > 0 && (
              <ul className="divide-y divide-border rounded-md border border-border" aria-live="polite">
                {uploads.map((item) => (
                  <li
                    key={`${item.file.name}-${item.file.size}-${item.file.lastModified}`}
                    className="flex min-w-0 items-center gap-3 px-3 py-2.5 text-sm"
                  >
                    {item.status === "UPLOADING" && <Loader2 className="size-4 shrink-0 animate-spin text-primary" />}
                    {item.status === "SUCCESS" && <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />}
                    {item.status === "PARTIAL" && <CircleAlert className="size-4 shrink-0 text-amber-600" />}
                    {item.status === "FAILED" && <XCircle className="size-4 shrink-0 text-red-600" />}
                    {item.status === "READY" && <FileText className="size-4 shrink-0 text-muted-foreground" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {UPLOAD_STATUS_LABELS[item.status]} ·{" "}
                        {(item.file.size / 1024 / 1024).toFixed(2)} MB
                        {item.error ? ` · ${item.error}` : ""}
                      </p>
                    </div>
                    {item.status === "READY" && (
                      <button
                        type="button"
                        onClick={() => removeFile(item.file)}
                        className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:size-9"
                        aria-label={`Bỏ file ${item.file.name}`}
                        title="Bỏ file"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              Gợi ý: đặt tên file theo quy ước{" "}
              <code className="rounded bg-muted px-1 py-0.5">
                &lt;Họ tên&gt;_&lt;Vị trí&gt;
              </code>{" "}
              (vd <code className="rounded bg-muted px-1 py-0.5">Than_Vinh_Trong_Frontend_Engineer.pdf</code>)
              để hệ thống tự nhận diện tên ứng viên chính xác hơn.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() =>
                uploads.some((item) =>
                  ["SUCCESS", "PARTIAL"].includes(item.status),
                )
                  ? router.push("/applications")
                  : router.back()
              }
            >
              {uploads.some((item) =>
                ["SUCCESS", "PARTIAL"].includes(item.status),
              )
                ? "Xem danh sách"
                : "Hủy"}
            </Button>
            <Button
              type="submit"
              disabled={
                pending ||
                jobs.length === 0 ||
                !uploads.some(
                  (item) => item.status === "READY" || item.status === "FAILED",
                )
              }
            >
              {pending
                ? "Đang tải lên..."
                : `Tải lên ${uploads.filter((item) => item.status === "READY" || item.status === "FAILED").length || ""} CV`}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
