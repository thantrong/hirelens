"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { ApplicationStatus } from "@/domain/enums";

const LABELS: Record<string, string> = {
  SHORTLISTED: "Shortlist",
  INTERVIEW: "Phỏng vấn",
  REJECTED: "Từ chối",
  HOLD: "Tạm hoãn",
};

export function StatusActions({
  appId,
  allowed,
}: {
  appId: string;
  allowed: ApplicationStatus[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function move(next: string) {
    setPending(next);
    setError(null);
    try {
      const res = await fetch(`/api/applications/${appId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Không thể cập nhật trạng thái.");
      } else {
        router.refresh();
      }
    } catch {
      setError("Có lỗi xảy ra.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div>
      {allowed.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Hiện chưa có thao tác trạng thái nào cho hồ sơ này.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {allowed.map((s) => (
            <Button
              key={s}
              size="sm"
              variant={s === "REJECTED" ? "danger" : "outline"}
              disabled={pending === s}
              onClick={() => move(s)}
            >
              {pending === s ? "Đang cập nhật..." : LABELS[s]}
            </Button>
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
