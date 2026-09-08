"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { RefreshCw } from "lucide-react";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? "Không thể hoàn tất thao tác.";
}

export function SyncInboxButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function sync() {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/inbound/sync", { method: "POST" });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as {
        created: number;
        reused: number;
        failed: number;
      };
      setMessage(
        `Đã nhận ${result.created} thư mới, ${result.reused} thư đã có${
          result.failed ? `, ${result.failed} lỗi` : ""
        }.`,
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Đồng bộ thất bại.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button onClick={sync} disabled={pending}>
        <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Đang đồng bộ" : "Đồng bộ Gmail"}
      </Button>
      <p className="min-h-4 max-w-72 text-right text-xs text-muted-foreground" aria-live="polite">
        {message}
      </p>
    </div>
  );
}

export function AssignInboundForm({
  inboundEmailId,
  jobs,
  initialJobId,
  retry = false,
}: {
  inboundEmailId: string;
  jobs: Array<{ id: string; title: string }>;
  initialJobId?: string;
  retry?: boolean;
}) {
  const router = useRouter();
  const [jobId, setJobId] = useState(initialJobId ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function assign() {
    if (!jobId) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/inbound/${inboundEmailId}/assign`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      if (!response.ok) throw new Error(await readError(response));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Phân loại thất bại.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-52 space-y-1.5">
      <label className="sr-only" htmlFor={`job-${inboundEmailId}`}>
        Chọn vị trí tuyển dụng
      </label>
      <div className="flex gap-2">
        <Select
          id={`job-${inboundEmailId}`}
          value={jobId}
          onChange={(event) => setJobId(event.target.value)}
          className="min-w-36"
          disabled={pending}
        >
          <option value="">Chọn vị trí</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          variant={retry ? "outline" : "primary"}
          onClick={assign}
          disabled={!jobId || pending}
        >
          {pending ? "Đang gửi" : retry ? "Thử lại" : "Gán"}
        </Button>
      </div>
      <p className="min-h-4 text-xs text-destructive" aria-live="polite">
        {error}
      </p>
    </div>
  );
}
