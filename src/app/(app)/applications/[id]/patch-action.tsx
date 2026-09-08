"use client";
// HR xac nhan / bo qua mot Candidate patch NEEDS_REVIEW.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";

const TERMINAL_PATCH_STATUSES = new Set([
  "APPLIED",
  "REJECTED_BY_HR",
  "REJECTED_STALE",
  "REJECTED_CONFLICT",
  "REJECTED_INVALID",
]);

export function PatchAction({
  appId,
  evaluationId,
  patchId,
}: {
  appId: string;
  evaluationId: string;
  patchId: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const act = async (action: "apply" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/applications/${appId}/patches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evaluationId, patchId, action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (TERMINAL_PATCH_STATUSES.has(data?.status)) {
          router.refresh();
        }
        setError(data?.message ?? "Không thể cập nhật gợi ý.");
        return;
      }
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => act("apply")}
      >
        <Check className="size-3.5" /> Xác nhận
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => act("reject")}
      >
        <X className="size-3.5" /> Bỏ qua
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
