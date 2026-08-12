"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function JobStatusToggle({
  jobId,
  status,
}: {
  jobId: string;
  status: "OPEN" | "CLOSED";
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = status === "OPEN" ? "CLOSED" : "OPEN";

  async function toggle() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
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
      setPending(false);
    }
  }

  return (
    <div>
      <Button
        variant={next === "CLOSED" ? "outline" : "secondary"}
        size="sm"
        onClick={toggle}
        disabled={pending}
      >
        {pending ? "Đang cập nhật..." : next === "CLOSED" ? "Đóng tin" : "Mở lại tin"}
      </Button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
