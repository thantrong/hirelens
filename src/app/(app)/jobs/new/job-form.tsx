"use client";

// Form tao/sua tin tuyen dung - JD chi tiet theo cau truc mau itviec:
// Thong tin chung -> Dia diem & luong -> Mo ta (overview/trach nhiem/yeu cau/
// quyen loi) -> Ky nang. Ho tro ca che do tao (POST /api/jobs) va sua
// (PATCH /api/jobs/:id) qua props initial + mode.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { JobLevelSchema, WorkTypeSchema } from "@/domain/enums";
import { jobLevelLabel, workTypeLabel } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface JobFormInitial {
  id?: string;
  title?: string;
  department?: string | null;
  level?: string;
  minYearsExperience?: number;
  description?: string | null;
  responsibilities?: string | null;
  requirements?: string | null;
  benefits?: string | null;
  location?: string | null;
  workType?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  applicationDeadline?: string | null;
  requiredSkills?: unknown;
  niceToHaveSkills?: unknown;
  // Phase 7 - nhap nhanh JD: canh bao tu AI khi trich xuat draft.
  importWarnings?: string[];
}

function skillsToText(v: unknown): string {
  return Array.isArray(v) ? v.join("\n") : "";
}

function toDateInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

export function JobForm({ initial, mode = "create" }: { initial?: JobFormInitial; mode?: "create" | "edit" }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);

    const toLines = (v: FormDataEntryValue | null) =>
      String(v ?? "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    const numOrNull = (v: FormDataEntryValue | null) => {
      const n = Number(v ?? "");
      return Number.isFinite(n) && String(v ?? "").trim() !== "" ? Math.round(n) : null;
    };
    const deadlineRaw = String(form.get("applicationDeadline") ?? "").trim();

    const payload: Record<string, unknown> = {
      title: String(form.get("title") ?? "").trim(),
      department: String(form.get("department") ?? "").trim() || undefined,
      level: String(form.get("level") ?? "MIDDLE"),
      description: String(form.get("description") ?? "").trim() || undefined,
      responsibilities: String(form.get("responsibilities") ?? "").trim() || undefined,
      requirements: String(form.get("requirements") ?? "").trim() || undefined,
      benefits: String(form.get("benefits") ?? "").trim() || undefined,
      location: String(form.get("location") ?? "").trim() || undefined,
      workType: String(form.get("workType") ?? "AT_OFFICE"),
      salaryMin: numOrNull(form.get("salaryMin")),
      salaryMax: numOrNull(form.get("salaryMax")),
      applicationDeadline: deadlineRaw ? new Date(deadlineRaw).toISOString() : null,
      requiredSkills: toLines(form.get("requiredSkills")),
      niceToHaveSkills: toLines(form.get("niceToHaveSkills")),
      minYearsExperience: Number(form.get("minYearsExperience") ?? 0) || 0,
    };

    try {
      const res = await fetch(
        mode === "edit" ? `/api/jobs/${initial?.id}` : "/api/jobs",
        {
          method: mode === "edit" ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Không thể lưu tin tuyển dụng.");
        return;
      }
      router.push(`/jobs/${data.job.id}`);
      router.refresh();
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  const sectionTitle = "text-sm font-semibold text-primary uppercase tracking-wide";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{mode === "edit" ? "Chỉnh sửa tin tuyển dụng" : "Thông tin vị trí"}</CardTitle>
        <CardDescription>
          Kỹ năng nhập mỗi dòng một kỹ năng. JD càng chi tiết thì AI chấm điểm càng chính xác.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-6">
          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {initial?.importWarnings && initial.importWarnings.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p className="font-medium">Ghi chú từ AI khi đọc JD:</p>
              <ul className="mt-1 list-disc pl-5">
                {initial.importWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <section className="space-y-4">
            <h2 className={sectionTitle}>1. Thông tin chung</h2>
            <div className="space-y-2">
              <Label htmlFor="title">Tiêu đề vị trí *</Label>
              <Input id="title" name="title" required defaultValue={initial?.title} placeholder="Ví dụ: Senior Frontend Engineer" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="department">Phòng ban</Label>
                <Input id="department" name="department" defaultValue={initial?.department ?? ""} placeholder="Ví dụ: Engineering" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="level">Cấp bậc</Label>
                <Select id="level" name="level" defaultValue={initial?.level ?? "MIDDLE"}>
                  {JobLevelSchema.options.map((l) => (
                    <option key={l} value={l}>
                      {jobLevelLabel(l)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="minYearsExperience">Kinh nghiệm tối thiểu (năm)</Label>
                <Input id="minYearsExperience" name="minYearsExperience" type="number" min={0} defaultValue={initial?.minYearsExperience ?? 0} />
              </div>
            </div>
          </section>

          <section className="space-y-4 border-t border-border pt-5">
            <h2 className={sectionTitle}>2. Địa điểm & lương</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="location">Địa điểm làm việc</Label>
                <Input id="location" name="location" defaultValue={initial?.location ?? ""} placeholder="Ví dụ: Q.Tân Phú, TP.HCM" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="workType">Hình thức</Label>
                <Select id="workType" name="workType" defaultValue={initial?.workType ?? "AT_OFFICE"}>
                  {WorkTypeSchema.options.map((w) => (
                    <option key={w} value={w}>{workTypeLabel(w)}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="salaryMin">Lương từ (triệu VND/tháng)</Label>
                <Input id="salaryMin" name="salaryMin" type="number" min={0} defaultValue={initial?.salaryMin ?? ""} placeholder="Bỏ trống nếu thỏa thuận" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="salaryMax">Lương đến (triệu VND/tháng)</Label>
                <Input id="salaryMax" name="salaryMax" type="number" min={0} defaultValue={initial?.salaryMax ?? ""} placeholder="Bỏ trống nếu thỏa thuận" />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="applicationDeadline">Hạn nhận hồ sơ</Label>
                <Input id="applicationDeadline" name="applicationDeadline" type="date" defaultValue={toDateInput(initial?.applicationDeadline)} />
              </div>
            </div>
          </section>

          <section className="space-y-4 border-t border-border pt-5">
            <h2 className={sectionTitle}>3. Mô tả công việc</h2>
            <div className="space-y-2">
              <Label htmlFor="description">Giới thiệu tổng quan</Label>
              <Textarea id="description" name="description" rows={3} defaultValue={initial?.description ?? ""} placeholder="We are looking for... — đoạn giới thiệu ngắn về vị trí và team." />
            </div>
            <div className="space-y-2">
              <Label htmlFor="responsibilities">Trách nhiệm</Label>
              <Textarea id="responsibilities" name="responsibilities" rows={6} defaultValue={initial?.responsibilities ?? ""} placeholder={"Phát triển tính năng game bằng Unity Engine\nTối ưu hiệu năng và đảm bảo build ổn định\nPhối hợp với designer và artist"} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="requirements">Yêu cầu ứng viên</Label>
              <Textarea id="requirements" name="requirements" rows={6} defaultValue={initial?.requirements ?? ""} placeholder={"Có kinh nghiệm dùng Unity cho game development\nThành thạo C#\nTư duy logic và giải quyết vấn đề tốt"} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="benefits">Quyền lợi / Vì sao nên gia nhập</Label>
              <Textarea id="benefits" name="benefits" rows={4} defaultValue={initial?.benefits ?? ""} placeholder={"Lương tháng thứ 13, làm 5 ngày/tuần\nCompany trip thường niên, team building quý\nBảo hiểm sức khỏe cao cấp"} />
            </div>
          </section>

          <section className="space-y-4 border-t border-border pt-5">
            <h2 className={sectionTitle}>4. Kỹ năng</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="requiredSkills">Kỹ năng bắt buộc</Label>
                <Textarea id="requiredSkills" name="requiredSkills" defaultValue={skillsToText(initial?.requiredSkills)} placeholder={"Unity\nC#\nC++"} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="niceToHaveSkills">Kỹ năng cộng điểm</Label>
                <Textarea id="niceToHaveSkills" name="niceToHaveSkills" defaultValue={skillsToText(initial?.niceToHaveSkills)} placeholder={"AWS\nDocker"} />
              </div>
            </div>
          </section>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Hủy
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Đang lưu..." : mode === "edit" ? "Lưu thay đổi" : "Tạo tin tuyển dụng"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
