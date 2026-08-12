"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { JobLevelSchema } from "@/domain/enums";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function JobForm() {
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

    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: String(form.get("title") ?? "").trim(),
          department: String(form.get("department") ?? "").trim() || undefined,
          level: String(form.get("level") ?? "MIDDLE"),
          description: String(form.get("description") ?? "").trim() || undefined,
          requiredSkills: toLines(form.get("requiredSkills")),
          niceToHaveSkills: toLines(form.get("niceToHaveSkills")),
          minYearsExperience: Number(form.get("minYearsExperience") ?? 0) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Không thể tạo tin tuyển dụng.");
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Thông tin vị trí</CardTitle>
        <CardDescription>
          Kỹ năng nhập mỗi dòng một kỹ năng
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
            <Label htmlFor="title">Tiêu đề vị trí *</Label>
            <Input id="title" name="title" required placeholder="Ví dụ: Senior Frontend Engineer" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="department">Phòng ban</Label>
              <Input id="department" name="department" placeholder="Ví dụ: Engineering" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="level">Cấp bậc</Label>
              <Select id="level" name="level" defaultValue="MIDDLE">
                {JobLevelSchema.options.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="minYearsExperience">Số năm kinh nghiệm tối thiểu</Label>
            <Input
              id="minYearsExperience"
              name="minYearsExperience"
              type="number"
              min={0}
              defaultValue={0}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Mô tả công việc</Label>
            <Textarea id="description" name="description" placeholder="Mô tả trách nhiệm, yêu cầu..." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="requiredSkills">Kỹ năng bắt buộc</Label>
              <Textarea id="requiredSkills" name="requiredSkills" placeholder={"React\nTypeScript\nNode.js"} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="niceToHaveSkills">Kỹ năng cộng điểm</Label>
              <Textarea id="niceToHaveSkills" name="niceToHaveSkills" placeholder={"AWS\nDocker"} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Hủy
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Đang tạo..." : "Tạo tin tuyển dụng"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
