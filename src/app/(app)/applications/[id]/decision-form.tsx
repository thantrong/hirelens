"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HrDecisionTypeSchema } from "@/domain/enums";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const DECISION_LABELS: Record<string, string> = {
  SHORTLIST: "Shortlist",
  INTERVIEW: "Phỏng vấn",
  REJECT: "Từ chối",
  HOLD: "Tạm hoãn",
};

export function DecisionForm({ appId }: { appId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        setError(d.error ?? "Không thể tạo quyết định.");
      } else {
        (e.target as HTMLFormElement).reset();
        router.refresh();
      }
    } catch {
      setError("Có lỗi xảy ra.");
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
        <Select id="decision" name="decision" defaultValue="SHORTLIST">
          {HrDecisionTypeSchema.options.map((d) => (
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
