"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, Phone, MapPin, AtSign, Link2, Globe } from "lucide-react";

const ERROR_MESSAGES: Record<string, string> = {
  CANDIDATE_EMAIL_CONFLICT:
    "Email này đã tồn tại cho một ứng viên khác.",
  APP_NOT_FOUND_OR_FORBIDDEN:
    "Không tìm thấy hồ sơ hoặc bạn không có quyền chỉnh sửa.",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
};

interface CandidateProps {
  fullName: string;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
}

export function CandidateForm({
  candidate,
  appId,
}: {
  candidate: CandidateProps;
  appId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const body = {
      fullName: String(form.get("fullName") ?? "").trim(),
      email: String(form.get("email") ?? "").trim() || null,
      phone: String(form.get("phone") ?? "").trim() || null,
      location: String(form.get("location") ?? "").trim() || null,
      linkedinUrl: String(form.get("linkedinUrl") ?? "").trim() || null,
      githubUrl: String(form.get("githubUrl") ?? "").trim() || null,
      portfolioUrl: String(form.get("portfolioUrl") ?? "").trim() || null,
    };
    setPending(true);
    try {
      const res = await fetch(`/api/applications/${appId}/candidate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(ERROR_MESSAGES[data.error] ?? data.message ?? "Không thể lưu thông tin.");
        return;
      }
      router.refresh();
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  const linkedinUrl = candidate.linkedinUrl
    ? `https://www.linkedin.com/in/${candidate.linkedinUrl.replace(/^.*linkedin\.com\/in\//, "")}`
    : null;

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="cand-fullName">Họ và tên</Label>
        <Input id="cand-fullName" name="fullName" defaultValue={candidate.fullName} required />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cand-email">
            <Mail className="mr-1 inline size-3.5" /> Email
          </Label>
          <Input id="cand-email" name="email" type="email" defaultValue={candidate.email ?? ""} placeholder="a@email.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cand-phone">
            <Phone className="mr-1 inline size-3.5" /> SĐT
          </Label>
          <Input id="cand-phone" name="phone" defaultValue={candidate.phone ?? ""} placeholder="09xxxxxxxx" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cand-location">
          <MapPin className="mr-1 inline size-3.5" /> Địa điểm
        </Label>
        <Input id="cand-location" name="location" defaultValue={candidate.location ?? ""} placeholder="Hà Nội, TP. HCM..." />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cand-linkedin">
          <AtSign className="mr-1 inline size-3.5" /> LinkedIn
        </Label>
        <Input id="cand-linkedin" name="linkedinUrl" defaultValue={candidate.linkedinUrl ?? ""} placeholder="https://linkedin.com/in/..." />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cand-github">
          <Link2 className="mr-1 inline size-3.5" /> GitHub
        </Label>
        <Input id="cand-github" name="githubUrl" defaultValue={candidate.githubUrl ?? ""} placeholder="https://github.com/..." />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cand-portfolio">
          <Globe className="mr-1 inline size-3.5" /> Portfolio / Website
        </Label>
        <Input id="cand-portfolio" name="portfolioUrl" defaultValue={candidate.portfolioUrl ?? ""} placeholder="https://..." />
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Đang lưu..." : "Lưu thông tin"}
        </Button>
      </div>
      {linkedinUrl && (
        <p className="text-xs text-muted-foreground">
          LinkedIn:{" "}
          <a href={linkedinUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
            {linkedinUrl}
          </a>
        </p>
      )}
    </form>
  );
}
