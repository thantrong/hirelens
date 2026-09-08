import { requireUser } from "@/lib/session";
import { getEmailSettingsForUser } from "@/services/email-settings.service";
import { getSystemSettingsView } from "@/services/system-settings.service";
import { EmailSettingsForm } from "./email-settings-form";
import { SystemSettingsPanel } from "./system-settings-panel";
import { Settings } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const [settings, systemSettings] = await Promise.all([
    getEmailSettingsForUser(user),
    isAdmin ? getSystemSettingsView() : Promise.resolve(null),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase text-primary">Cấu hình</p>
        <div className="flex items-center gap-2">
          <Settings className="size-6 text-primary" aria-hidden="true" />
          <h1 className="text-2xl font-bold tracking-normal">Email tuyển dụng</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Quản lý thông tin người gửi và nội dung thư dùng trong quy trình tuyển dụng.
        </p>
      </div>

      <EmailSettingsForm settings={settings} />

      {isAdmin && systemSettings && (
        <section className="space-y-4 border-t border-border pt-6">
          <div>
            <h2 className="text-lg font-bold tracking-normal">Tích hợp hệ thống</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Cấu hình khóa AI và kết nối Gmail ngay tại đây — không cần chỉnh file
              trên máy chủ. Chỉ quản trị viên nhìn thấy mục này.
            </p>
          </div>
          <SystemSettingsPanel initial={systemSettings} />
        </section>
      )}
    </div>
  );
}
