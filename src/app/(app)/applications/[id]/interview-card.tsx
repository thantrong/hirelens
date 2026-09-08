"use client";

// Theu lich phong van tren trang chi tiet ho so + trang thai nhac lich.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarX2, Loader2 } from "lucide-react";

export interface InterviewScheduleDto {
  scheduledAt: string;
  durationMin: number;
  location: string | null;
  notes: string | null;
  status: string;
  reminderSentAt: string | null;
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function InterviewCard({
  appId,
  initial,
}: {
  appId: string;
  initial: InterviewScheduleDto | null;
}) {
  const router = useRouter();
  const [schedule, setSchedule] = useState(initial);
  const [editing, setEditing] = useState(!initial || initial.status !== "SCHEDULED");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(() => ({
    scheduledAt:
      initial && initial.status === "SCHEDULED" ? toLocalInput(initial.scheduledAt) : "",
    durationMin: String(initial?.durationMin ?? 60),
    location: initial?.location ?? "",
    notes: initial?.notes ?? "",
  }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.scheduledAt) {
      setError("Vui lòng chọn thời gian phỏng vấn.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/applications/${appId}/interview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: form.scheduledAt,
          durationMin: Number(form.durationMin),
          location: form.location || undefined,
          notes: form.notes || undefined,
        }),
      });
      const data = (await res.json()) as { schedule?: InterviewScheduleDto; message?: string };
      if (!res.ok) throw new Error(data.message ?? `Lỗi ${res.status}`);
      if (data.schedule) setSchedule(data.schedule);
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được lịch.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelSchedule() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/applications/${appId}/interview`, { method: "PATCH" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(data.message ?? `Lỗi ${res.status}`);
      }
      setSchedule((s) => (s ? { ...s, status: "CANCELLED" } : s));
      setEditing(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không hủy được lịch.");
    } finally {
      setBusy(false);
    }
  }

  const scheduledView =
    schedule && schedule.status === "SCHEDULED" ? (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <CalendarClock className="size-4 text-primary" />
          <span className="font-medium">
            {new Date(schedule.scheduledAt).toLocaleString("vi-VN", {
              weekday: "long",
              hour: "2-digit",
              minute: "2-digit",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })}
          </span>
          <span className="text-muted-foreground">({schedule.durationMin} phút)</span>
        </div>
        {schedule.location && (
          <p className="break-words text-sm text-muted-foreground">📍 {schedule.location}</p>
        )}
        {schedule.notes && <p className="text-sm text-muted-foreground">📝 {schedule.notes}</p>}
        <p className="text-xs text-muted-foreground">
          {schedule.reminderSentAt
            ? `✅ Đã gửi email nhắc lịch (${new Date(schedule.reminderSentAt).toLocaleString("vi-VN")})`
            : "⏳ Email nhắc lịch sẽ tự gửi trong vòng 24h trước giờ hẹn."}
        </p>
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setForm({
                scheduledAt: toLocalInput(schedule.scheduledAt),
                durationMin: String(schedule.durationMin),
                location: schedule.location ?? "",
                notes: schedule.notes ?? "",
              });
              setEditing(true);
            }}
            className="rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted/60"
          >
            Đổi lịch
          </button>
          <button
            type="button"
            onClick={cancelSchedule}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            <CalendarX2 className="size-4" /> Hủy lịch
          </button>
        </div>
      </div>
    ) : null;

  return (
    <div className="space-y-3">
      {scheduledView}
      {editing && (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Thời gian</span>
              <input
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))}
                required
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Thời lượng</span>
              <select
                value={form.durationMin}
                onChange={(e) => setForm((f) => ({ ...f, durationMin: e.target.value }))}
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm"
              >
                {[30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {m} phút
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Link họp / địa chỉ</span>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="https://meet... hoặc văn phòng"
              maxLength={500}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Ghi chú (kèm email nhắc)</span>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2}
              maxLength={2000}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-sm"
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {schedule?.status === "SCHEDULED" ? "Cập nhật lịch" : "Lên lịch phỏng vấn"}
          </button>
        </form>
      )}
    </div>
  );
}
