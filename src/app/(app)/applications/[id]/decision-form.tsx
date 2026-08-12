"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { HrDecisionType } from "@/domain/enums";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Info } from "lucide-react";

const DECISION_LABELS: Record<HrDecisionType, string> = {
  SHORTLIST: "Shortlist",
  INTERVIEW: "Phỏng vấn",
  REJECT: "Từ chối",
  HOLD: "Tạm hoãn",
};

// P1.2: Map loi domain sang thong diep tieng Viet cho HR, khong lo ma code.
const ERROR_MESSAGES: Record<string, string> = {
  INVALID_TRANSITION:
    "Quyết định này không hợp lệ với trạng thái hiện tại của hồ sơ.",
  APP_NOT_FOUND_OR_FORBIDDEN: "Không tìm thấy hồ sơ hoặc bạn không có quyền.",
};

export function DecisionForm({
  appId,
  allowed,
  lockedMessage,
}: {
  appId: string;
  allowed: HrDecisionType[];
  lockedMessage?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // P1.2: Khong co quyet dinh hop le -> khong render form, giai thich ro rang.
  if (allowed.length === 0) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        {lockedMessage ?? "Hiện chưa có quyết định nào được phép cho hồ sơ này."}
      </p>
    );
  }

  const [firstDecision] = allowed;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);

    try {
      const res = await fetch(`/api/applications/${appId}/decisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: String(form.get("decision")),
          reason: String(form.get("reason") ?? "").trim() || undefined,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const code = typeof d.error === "string" ? d.error : "";
        setError(ERROR_MESSAGES[code] ?? "Không thể tạo quyết định, vui lòng thử lại.");
      } else {
        (e.target as HTMLFormElement).reset();
        router.refresh();
      }
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="decision">Quyết định</Label>
        <Select key={allowed.join(",")} id="decision" name="decision" defaultValue={firstDecision}>
          {allowed.map((d) => (
            <option key={d} value={d}>
              {DECISION_LABELS[d]}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="reason">Lý do (ghi chú)</Label>
        <Textarea id="reason" name="reason" placeholder="Ghi chú cho quyết định..." />
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Đang lưu..." : "Lưu quyết định"}
      </Button>
    </form>
  );
}
