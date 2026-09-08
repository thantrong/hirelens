"use client";
// Bảng cấu hình tích hợp hệ thống (chỉ ADMIN): nhập khóa AI + OAuth Gmail ngay
// trong giao diện thay vì sửa file .env. Secret hiển thị dạng mask; ô nhập bỏ
// trống khi lưu = giữ nguyên giá trị cũ. Nút "Kiểm tra kết nối" gọi endpoint
// thật để xác nhận khóa hợp lệ.
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  CheckCircle2,
  CircleAlert,
  KeyRound,
  Mail,
  PlugZap,
  Save,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

export interface SettingInfo {
  key: string;
  label: string;
  secret: boolean;
  configured: boolean;
  source: "db" | "env" | "none";
  value?: string;
  masked?: string;
}

export interface SystemSettingsView {
  dedicatedSecretsKey: boolean;
  settings: SettingInfo[];
  ai: { configured: boolean; provider: string | null; model: string | null };
  gmail: {
    configured: boolean;
    mailboxAddress: string | null;
    sendFrom: string | null;
  };
}

type Result = { ok: boolean; text: string } | null;

function SourceBadge({ info }: { info: SettingInfo | undefined }) {
  if (!info || !info.configured) {
    return <Badge variant="outline">Chưa cấu hình</Badge>;
  }
  return (
    <Badge variant={info.source === "db" ? "success" : "secondary"}>
      {info.source === "db" ? "Đã lưu trong hệ thống" : "Từ file cấu hình (.env)"}
    </Badge>
  );
}

function ResultMessage({ result }: { result: Result }) {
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

async function readBody(response: Response): Promise<{
  settings?: SystemSettingsView;
  error?: string;
  message?: string;
  ok?: boolean;
}> {
  return (await response.json().catch(() => ({}))) as {
    settings?: SystemSettingsView;
    error?: string;
    message?: string;
    ok?: boolean;
  };
}

export function SystemSettingsPanel({ initial }: { initial: SystemSettingsView }) {
  const router = useRouter();
  const [view, setView] = useState<SystemSettingsView>(initial);
  const [aiPending, setAiPending] = useState(false);
  const [gmailPending, setGmailPending] = useState(false);
  const [companyPending, setCompanyPending] = useState(false);
  const [aiResult, setAiResult] = useState<Result>(null);
  const [gmailResult, setGmailResult] = useState<Result>(null);
  const [companyResult, setCompanyResult] = useState<Result>(null);
  const [testPending, setTestPending] = useState<"ai" | "gmail" | null>(null);

  const byKey = new Map(view.settings.map((s) => [s.key, s]));
  const get = (key: string) => byKey.get(key);

  function applyView(next: SystemSettingsView | undefined) {
    if (next) {
      setView(next);
      router.refresh();
    }
  }

  async function saveAi(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAiPending(true);
    setAiResult(null);
    const form = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = {
      provider: String(form.get("provider") ?? "gemini"),
      model: String(form.get("model") ?? "").trim(),
    };
    const geminiKeys = String(form.get("geminiApiKeys") ?? "").trim();
    if (geminiKeys) payload.geminiApiKeys = geminiKeys;
    const opencodeKey = String(form.get("opencodeApiKey") ?? "").trim();
    if (opencodeKey) payload.opencodeApiKey = opencodeKey;
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ai: payload }),
      });
      const body = await readBody(response);
      if (!response.ok) throw new Error(body.error ?? "Không thể lưu cấu hình AI.");
      applyView(body.settings);
      setAiResult({ ok: true, text: "Đã lưu cấu hình AI." });
    } catch (error) {
      setAiResult({
        ok: false,
        text: error instanceof Error ? error.message : "Không thể lưu cấu hình AI.",
      });
    } finally {
      setAiPending(false);
    }
  }

  async function saveGmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGmailPending(true);
    setGmailResult(null);
    const form = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = {
      clientId: String(form.get("clientId") ?? "").trim(),
      mailboxAddress: String(form.get("mailboxAddress") ?? "").trim(),
      sendFrom: String(form.get("sendFrom") ?? "").trim(),
    };
    const clientSecret = String(form.get("clientSecret") ?? "").trim();
    if (clientSecret) payload.clientSecret = clientSecret;
    const refreshToken = String(form.get("refreshToken") ?? "").trim();
    if (refreshToken) payload.refreshToken = refreshToken;
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gmail: payload }),
      });
      const body = await readBody(response);
      if (!response.ok) throw new Error(body.error ?? "Không thể lưu cấu hình Gmail.");
      applyView(body.settings);
      setGmailResult({ ok: true, text: "Đã lưu cấu hình Gmail." });
    } catch (error) {
      setGmailResult({
        ok: false,
        text: error instanceof Error ? error.message : "Không thể lưu cấu hình Gmail.",
      });
    } finally {
      setGmailPending(false);
    }
  }

  async function saveCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCompanyPending(true);
    setCompanyResult(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company: { name: String(form.get("name") ?? "") } }),
      });
      const body = await readBody(response);
      if (!response.ok) throw new Error(body.error ?? "Không thể lưu tên công ty.");
      applyView(body.settings);
      setCompanyResult({ ok: true, text: "Đã lưu tên công ty." });
    } catch (error) {
      setCompanyResult({
        ok: false,
        text: error instanceof Error ? error.message : "Không thể lưu tên công ty.",
      });
    } finally {
      setCompanyPending(false);
    }
  }

  async function removeKeys(keys: string[], label: string) {
    if (!window.confirm(`Xóa cấu hình ${label} đã lưu trong hệ thống? Hệ thống sẽ quay về dùng file .env (nếu có).`)) {
      return;
    }
    try {
      const response = await fetch("/api/admin/settings", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keys }),
      });
      const body = await readBody(response);
      if (!response.ok) throw new Error(body.error ?? "Không thể xóa cấu hình.");
      applyView(body.settings);
    } catch {
      // Giu trang thai hien tai; nguoi dung co the thu lai.
    }
  }

  async function testConnection(target: "ai" | "gmail") {
    setTestPending(target);
    const setResult = target === "ai" ? setAiResult : setGmailResult;
    setResult(null);
    try {
      const response = await fetch("/api/admin/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const body = await readBody(response);
      if (!response.ok) throw new Error(body.error ?? "Không thể kiểm tra kết nối.");
      setResult({ ok: Boolean(body.ok), text: body.message ?? "Đã kiểm tra xong." });
    } catch (error) {
      setResult({
        ok: false,
        text: error instanceof Error ? error.message : "Không thể kiểm tra kết nối.",
      });
    } finally {
      setTestPending(null);
    }
  }

  const geminiKeys = get("ai.geminiApiKeys");
  const opencodeKey = get("ai.opencodeApiKey");
  const clientSecret = get("gmail.clientSecret");
  const refreshToken = get("gmail.refreshToken");

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <StatusPill
            ok={view.ai.configured}
            label={`AI chấm điểm CV${view.ai.model ? ` · ${view.ai.model}` : ""}`}
          />
          <StatusPill ok={view.gmail.configured} label="Kết nối Gmail (nhận & gửi)" />
          <StatusPill
            ok={Boolean(view.gmail.mailboxAddress)}
            label="Hộp thư nhận CV"
          />
        </div>
        {!view.dedicatedSecretsKey && (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
            Khóa bảo mật đang được dẫn xuất tự động cho môi trường demo. Khi triển
            khai thật, hãy đặt biến SECRETS_KEY trên máy chủ để bảo vệ cấu hình đã lưu.
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="size-5 text-primary" /> AI chấm điểm CV
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveAi} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="ai-provider">Nhà cung cấp</Label>
                <select
                  id="ai-provider"
                  name="provider"
                  defaultValue={view.ai.provider ?? "gemini"}
                  className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="gemini">Google Gemini (khuyến nghị)</option>
                  <option value="opencode-zen">OpenCode Zen</option>
                  <option value="fake">Mô hình giả lập (demo, không cần khóa)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="geminiApiKeys">Khóa API Gemini</Label>
                  <SourceBadge info={geminiKeys} />
                </div>
                <Textarea
                  id="geminiApiKeys"
                  name="geminiApiKeys"
                  rows={2}
                  className="resize-y font-mono text-xs"
                  placeholder={
                    geminiKeys?.masked
                      ? `Đang dùng: ${geminiKeys.masked} — nhập khóa mới để thay thế`
                      : "Dán khóa API (hỗ trợ nhiều khóa, mỗi khóa một dòng)"
                  }
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  Lấy khóa miễn phí tại{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary underline"
                  >
                    Google AI Studio
                  </a>
                  . Bỏ trống nếu muốn giữ khóa hiện tại.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ai-model">Tên mô hình</Label>
                <Input
                  id="ai-model"
                  name="model"
                  defaultValue={view.ai.model ?? ""}
                  placeholder="gemini-3.5-flash-lite"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="opencodeApiKey">Khóa API OpenCode Zen</Label>
                  <SourceBadge info={opencodeKey} />
                </div>
                <Input
                  id="opencodeApiKey"
                  name="opencodeApiKey"
                  type="password"
                  autoComplete="new-password"
                  placeholder={
                    opencodeKey?.masked
                      ? `Đang dùng: ${opencodeKey.masked} — nhập khóa mới để thay thế`
                      : "Chỉ cần khi chọn nhà cung cấp OpenCode Zen"
                  }
                />
              </div>

              <ResultMessage result={aiResult} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={aiPending}>
                  {aiPending ? "Đang lưu..." : (<><Save className="size-4" /> Lưu cấu hình AI</>)}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={testPending !== null}
                  onClick={() => testConnection("ai")}
                >
                  {testPending === "ai" ? (
                    "Đang kiểm tra..."
                  ) : (
                    <><PlugZap className="size-4" /> Kiểm tra kết nối</>
                  )}
                </Button>
                {(geminiKeys?.source === "db" || opencodeKey?.source === "db") && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      removeKeys(
                        ["ai.geminiApiKeys", "ai.opencodeApiKey", "ai.provider", "ai.model"],
                        "AI",
                      )
                    }
                  >
                    <Trash2 className="size-4" /> Xóa cấu hình đã lưu
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="size-5 text-primary" /> Kết nối Gmail
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveGmail} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="clientId">OAuth Client ID</Label>
                    <SourceBadge info={get("gmail.clientId")} />
                  </div>
                  <Input
                    id="clientId"
                    name="clientId"
                    defaultValue={get("gmail.clientId")?.value ?? ""}
                    placeholder="xxxx.apps.googleusercontent.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="clientSecret">OAuth Client Secret</Label>
                    <SourceBadge info={clientSecret} />
                  </div>
                  <Input
                    id="clientSecret"
                    name="clientSecret"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      clientSecret?.masked
                        ? `Đang dùng: ${clientSecret.masked} — nhập giá trị mới để thay thế`
                        : "Bí mật ứng dụng OAuth"
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="refreshToken">Refresh Token</Label>
                    <SourceBadge info={refreshToken} />
                  </div>
                  <Input
                    id="refreshToken"
                    name="refreshToken"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      refreshToken?.masked
                        ? `Đang dùng: ${refreshToken.masked} — nhập giá trị mới để thay thế`
                        : "Token dài hạn của hộp thư"
                    }
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="mailboxAddress">Hộp thư nhận CV</Label>
                    <Input
                      id="mailboxAddress"
                      name="mailboxAddress"
                      type="email"
                      defaultValue={view.gmail.mailboxAddress ?? ""}
                      placeholder="cv@congty.vn"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sendFrom">Địa chỉ gửi email</Label>
                    <Input
                      id="sendFrom"
                      name="sendFrom"
                      type="email"
                      defaultValue={view.gmail.sendFrom ?? ""}
                      placeholder="hr@congty.vn"
                    />
                  </div>
                </div>

                <p className="text-xs leading-5 text-muted-foreground">
                  Tạo OAuth client trong{" "}
                  <a
                    href="https://console.cloud.google.com/apis/credentials"
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary underline"
                  >
                    Google Cloud Console
                  </a>{" "}
                  với quyền đọc Gmail và gửi thư (gmail.send). Các ô bí mật bỏ
                  trống sẽ giữ nguyên giá trị hiện tại.
                </p>

                <ResultMessage result={gmailResult} />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={gmailPending}>
                    {gmailPending ? "Đang lưu..." : (<><Save className="size-4" /> Lưu cấu hình Gmail</>)}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={testPending !== null}
                    onClick={() => testConnection("gmail")}
                  >
                    {testPending === "gmail" ? (
                      "Đang kiểm tra..."
                    ) : (
                      <><PlugZap className="size-4" /> Kiểm tra kết nối</>
                    )}
                  </Button>
                  {view.settings.some(
                    (s) => s.key.startsWith("gmail.") && s.source === "db",
                  ) && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        removeKeys(
                          view.settings
                            .filter((s) => s.key.startsWith("gmail."))
                            .map((s) => s.key),
                          "Gmail",
                        )
                      }
                    >
                      <Trash2 className="size-4" /> Xóa cấu hình đã lưu
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-5 text-primary" /> Thông tin chung
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveCompany} className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="companyName">Tên công ty (dùng trong email)</Label>
                    <SourceBadge info={get("company.name")} />
                  </div>
                  <Input
                    id="companyName"
                    name="name"
                    defaultValue={get("company.name")?.value ?? ""}
                    placeholder="Công ty ABC"
                    maxLength={120}
                  />
                </div>
                <ResultMessage result={companyResult} />
                <Button type="submit" disabled={companyPending}>
                  {companyPending ? "Đang lưu..." : (<><Save className="size-4" /> Lưu thông tin</>)}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-sm">
      {ok ? (
        <CheckCircle2 className="size-4 text-emerald-600" />
      ) : (
        <CircleAlert className="size-4 text-amber-500" />
      )}
      <span className={ok ? "text-foreground" : "text-muted-foreground"}>{label}</span>
    </span>
  );
}
