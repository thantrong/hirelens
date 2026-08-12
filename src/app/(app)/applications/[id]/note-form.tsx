"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function NoteForm({ appId }: { appId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const content = String(form.get("content") ?? "").trim();
    if (!content) {
      setError("Nội dung ghi chú không được để trống.");
      setPending(false);
      return;
    }

    try {
      const res = await fetch(`/api/applications/${appId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? "Không thể thêm ghi chú.");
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
      <Textarea name="content" placeholder="Nhập ghi chú về ứng viên..." />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Đang lưu..." : "Thêm ghi chú"}
      </Button>
    </form>
  );
}
