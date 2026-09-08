"use client";
// Nut chay / danh gia lai AI (Phase 4). POST /api/applications/:id/evaluate.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

export function EvaluationAction({
  appId,
  label,
  variant = "primary",
  disabled = false,
  force = false,
}: {
  appId: string;
  label: string;
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  disabled?: boolean;
  force?: boolean;
}) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handle = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/applications/${appId}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message ?? "Không thể chạy đánh giá.");
        return;
      }
      if (data?.status === "RUNNING") {
        setError("Đánh giá đang chạy ở một phiên khác.");
      }
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button
        variant={variant}
        onClick={handle}
        disabled={disabled || running}
        className="w-full"
      >
        {running ? <Loader2 className="size-4 animate-spin" /> : null}
        {running ? "Đang xử lý..." : label}
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
