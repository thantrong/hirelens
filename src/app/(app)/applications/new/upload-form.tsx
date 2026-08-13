"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Upload, FileText } from "lucide-react";

const MAX_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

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
  const [fileName, setFileName] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const form = new FormData(e.currentTarget);
    const file = form.get("resume") as File | null;
    if (!file || file.size === 0) {
      setError("Vui lòng chọn file CV.");
      return;
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Định dạng không hỗ trợ. Chỉ chấp nhận PDF hoặc DOCX.");
      return;
    }
    if (file.size > MAX_SIZE) {
      setError("File vượt quá 10MB.");
      return;
    }

    setPending(true);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Không thể tải lên CV.");
        return;
      }
      const warnings: string[] = Array.isArray(data.warnings) ? data.warnings : [];
      const qs = warnings.length
        ? `?warn=${encodeURIComponent(warnings.join("|"))}`
        : "";
      router.push(`/applications/${data.application.id}${qs}`);
      router.refresh();
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Thông tin ứng viên</CardTitle>
        <CardDescription>
          Chỉ cần chọn Job + file CV. Các trường thông tin ứng viên có thể
          bỏ trống để hệ thống tự quét từ CV.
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
            <Label htmlFor="fullName">Họ và tên</Label>
            <Input id="fullName" name="fullName" placeholder="Nguyễn Văn A (để trống để tự quét)" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" placeholder="a@email.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Số điện thoại</Label>
              <Input id="phone" name="phone" placeholder="09xxxxxxxx" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="location">Địa điểm</Label>
            <Input id="location" name="location" placeholder="Hà Nội, TP. HCM..." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="linkedinUrl">LinkedIn</Label>
              <Input id="linkedinUrl" name="linkedinUrl" placeholder="https://linkedin.com/in/..." />
            </div>
            <div className="space-y-2">
              <Label htmlFor="githubUrl">GitHub</Label>
              <Input id="githubUrl" name="githubUrl" placeholder="https://github.com/..." />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="portfolioUrl">Portfolio / Website</Label>
            <Input id="portfolioUrl" name="portfolioUrl" placeholder="https://..." />
          </div>
          <div className="space-y-2">
            <Label htmlFor="resume">File CV *</Label>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/30 p-8 text-center hover:bg-muted/50">
              <Upload className="size-6 text-muted-foreground" />
              {fileName ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                  <FileText className="size-4" /> {fileName}
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">
                  Kéo thả hoặc bấm để chọn file CV
                </span>
              )}
              <input
                id="resume"
                name="resume"
                type="file"
                accept=".pdf,.docx"
                className="hidden"
                onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Gợi ý: đặt tên file theo quy ước{" "}
              <code className="rounded bg-muted px-1 py-0.5">
                &lt;Vị trí&gt;_&lt;Tên không dấu&gt;
              </code>{" "}
              (vd <code className="rounded bg-muted px-1 py-0.5">Frontend_Engineer_ThanVinhTrong.pdf</code>)
              để hệ thống tự nhận diện tên ứng viên chính xác hơn.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Hủy
            </Button>
            <Button type="submit" disabled={pending || jobs.length === 0}>
              {pending ? "Đang tải lên..." : "Tải lên CV"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
