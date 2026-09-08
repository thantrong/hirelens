"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2, Mail, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { EMAIL_TEMPLATE_TYPE_LABELS } from "@/domain/outbound-email";
import type { EmailSettingsView } from "@/services/email-settings.service";
import type { EmailTemplateType } from "@/domain/enums";

const PLACEHOLDERS = [
  "{{candidate_name}}",
  "{{candidate_email}}",
  "{{job_title}}",
  "{{company_name}}",
];

function ResultMessage({ result }: { result: { ok: boolean; text: string } | null }) {
  if (!result) return null;
  return (
    <p
      role="status"
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        result.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-red-200 bg-red-50 text-red-700",
      )}
    >
      {result.text}
    </p>
  );
}

export function EmailSettingsForm({ settings }: { settings: EmailSettingsView }) {
  const router = useRouter();
  const [activeType, setActiveType] = useState<EmailTemplateType>(
    "INTERVIEW_INVITATION",
  );
  const [identityPending, setIdentityPending] = useState(false);
  const [templatePending, setTemplatePending] = useState(false);
  const [identityResult, setIdentityResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [templateResult, setTemplateResult] = useState<{ ok: boolean; text: string } | null>(null);

  const template = settings.templates.find((item) => item.type === activeType)!;

  async function saveIdentity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIdentityPending(true);
    setIdentityResult(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/settings/email", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: String(form.get("companyName") ?? ""),
          senderEmail: String(form.get("senderEmail") ?? ""),
        }),
      });
      if (!response.ok) throw new Error();
      setIdentityResult({ ok: true, text: "Đã lưu thông tin người gửi." });
      router.refresh();
    } catch {
      setIdentityResult({ ok: false, text: "Không thể lưu. Hãy kiểm tra lại thông tin." });
    } finally {
      setIdentityPending(false);
    }
  }

  async function saveTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTemplatePending(true);
    setTemplateResult(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/settings/email/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: activeType,
          name: String(form.get("name") ?? ""),
          subjectTemplate: String(form.get("subjectTemplate") ?? ""),
          bodyTemplate: String(form.get("bodyTemplate") ?? ""),
        }),
      });
      if (!response.ok) throw new Error();
      setTemplateResult({ ok: true, text: "Đã lưu phiên bản mẫu thư mới." });
      router.refresh();
    } catch {
      setTemplateResult({
        ok: false,
        text: "Không thể lưu mẫu thư. Hãy kiểm tra tiêu đề, nội dung và các biến dữ liệu.",
      });
    } finally {
      setTemplatePending(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="size-5 text-primary" /> Thông tin người gửi
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveIdentity} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="companyName">Tên công ty</Label>
              <Input
                id="companyName"
                name="companyName"
                defaultValue={settings.companyName}
                maxLength={120}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senderEmail">Email người gửi</Label>
              <Input
                id="senderEmail"
                name="senderEmail"
                type="email"
                defaultValue={settings.senderEmail}
                placeholder="hr@company.com"
                required
              />
              <p className="text-xs leading-5 text-muted-foreground">
                Địa chỉ này cần được Gmail cho phép gửi thư hoặc xác nhận làm bí danh.
              </p>
            </div>
            <ResultMessage result={identityResult} />
            <Button type="submit" disabled={identityPending} className="w-full sm:w-auto">
              {identityPending ? (
                "Đang lưu..."
              ) : (
                <><Save className="size-4" /> Lưu thông tin</>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Mail className="size-5 text-primary" /> Nội dung email
            </CardTitle>
            <span className="text-xs font-medium text-muted-foreground">
              Phiên bản {template.version}
            </span>
          </div>
          <div className="grid grid-cols-2 rounded-md bg-muted p-1" role="tablist">
            {settings.templates.map((item) => (
              <button
                key={item.type}
                type="button"
                role="tab"
                aria-selected={activeType === item.type}
                onClick={() => {
                  setActiveType(item.type);
                  setTemplateResult(null);
                }}
                className={cn(
                  "min-h-10 cursor-pointer rounded-sm px-3 text-xs font-semibold transition-colors sm:text-sm",
                  activeType === item.type
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {EMAIL_TEMPLATE_TYPE_LABELS[item.type]}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <form key={`${template.type}-${template.version}`} onSubmit={saveTemplate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="templateName">Tên mẫu thư</Label>
              <Input id="templateName" name="name" defaultValue={template.name} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="subjectTemplate">Tiêu đề</Label>
              <Input
                id="subjectTemplate"
                name="subjectTemplate"
                defaultValue={template.subjectTemplate}
                maxLength={200}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bodyTemplate">Nội dung</Label>
              <Textarea
                id="bodyTemplate"
                name="bodyTemplate"
                defaultValue={template.bodyTemplate}
                className="min-h-72 resize-y leading-6"
                required
              />
            </div>
            <div className="flex flex-wrap gap-1.5" aria-label="Biến dữ liệu có thể sử dụng">
              {PLACEHOLDERS.map((placeholder) => (
                <code
                  key={placeholder}
                  className="rounded border border-border bg-muted px-2 py-1 text-xs text-muted-foreground"
                >
                  {placeholder}
                </code>
              ))}
            </div>
            <ResultMessage result={templateResult} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CheckCircle2 className="size-4 text-emerald-600" /> Lịch sử thư đã gửi không thay đổi.
              </p>
              <Button type="submit" disabled={templatePending}>
                {templatePending ? (
                  "Đang lưu..."
                ) : (
                  <><Save className="size-4" /> Lưu phiên bản mới</>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
