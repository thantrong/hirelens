"use client";

// Kanban pipeline: keo the giua cac cot de dat quyet dinh HR.
// Dung HTML5 drag events (khong them dependency). Server tu choi transition
// khong hop le qua state machine - client chi optimistic + revert khi loi.
import { useMemo, useState } from "react";
import Link from "next/link";

interface BoardCardDto {
  id: string;
  candidateName: string;
  candidateEmail: string | null;
  jobTitle: string;
  status: string;
  recommendation: string;
  score: number | null;
  createdAt: string | Date;
}

const HR_COLUMNS: { key: string; label: string; decision?: string; accent: string }[] = [
  { key: "NEW", label: "Mới", accent: "border-slate-300" },
  { key: "SHORTLISTED", label: "Shortlist", decision: "SHORTLIST", accent: "border-emerald-300" },
  { key: "INTERVIEW", label: "Phỏng vấn", decision: "INTERVIEW", accent: "border-sky-300" },
  { key: "HOLD", label: "Tạm hoãn", decision: "HOLD", accent: "border-amber-300" },
  { key: "REJECTED", label: "Từ chối", decision: "REJECT", accent: "border-red-300" },
];
const SYSTEM_STATUSES = new Set(["UPLOADED", "PARSED", "SCREENED"]);

function columnOf(status: string): string {
  return SYSTEM_STATUSES.has(status) ? "NEW" : status;
}

function scoreTone(score: number | null) {
  if (score === null) return "bg-muted text-muted-foreground";
  if (score >= 75) return "bg-emerald-100 text-emerald-800";
  if (score >= 60) return "bg-amber-100 text-amber-800";
  return "bg-red-100 text-red-700";
}

export function BoardClient({ cards: initial }: { cards: BoardCardDto[] }) {
  const [cards, setCards] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [hoverCol, setHoverCol] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<string, BoardCardDto[]>();
    for (const col of HR_COLUMNS) map.set(col.key, []);
    for (const card of cards) {
      const key = columnOf(card.status);
      map.get(key)?.push(card);
    }
    return map;
  }, [cards]);

  async function move(cardId: string, colKey: string) {
    const target = HR_COLUMNS.find((c) => c.key === colKey);
    const card = cards.find((c) => c.id === cardId);
    if (!target?.decision || !card || columnOf(card.status) === colKey) return;
    const prev = cards;
    // Optimistic update.
    setCards((cur) => cur.map((c) => (c.id === cardId ? { ...c, status: target.key } : c)));
    try {
      const res = await fetch(`/api/applications/${cardId}/decisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: target.decision }),
      });
      if (!res.ok && res.status !== 201) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(data.message ?? `Lỗi ${res.status}`);
      }
    } catch (error) {
      setCards(prev); // revert
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Không cập nhật được trạng thái.",
      });
      setTimeout(() => setNotice(null), 4000);
    }
  }

  return (
    <div className="space-y-3">
      {notice && (
        <div role="alert" className={`rounded-md border px-3 py-2 text-sm ${notice.kind === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-border bg-card"}`}>
          {notice.text}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {HR_COLUMNS.map((col) => {
          const items = grouped.get(col.key) ?? [];
          const isHover = hoverCol === col.key;
          return (
            <section
              key={col.key}
              aria-label={`Cột ${col.label}`}
              onDragOver={(e) => {
                e.preventDefault();
                setHoverCol(col.key);
              }}
              onDragLeave={() => setHoverCol((h) => (h === col.key ? null : h))}
              onDrop={(e) => {
                e.preventDefault();
                setHoverCol(null);
                if (dragId) move(dragId, col.key);
                setDragId(null);
              }}
              className={`flex min-h-[240px] flex-col rounded-lg border-2 border-dashed p-2 transition-colors ${col.accent} ${isHover ? "bg-primary/5 border-solid" : "bg-muted/30"}`}
            >
              <header className="mb-2 flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold">{col.label}</h2>
                <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground shadow-sm">
                  {items.length}
                </span>
              </header>
              <div className="flex flex-1 flex-col gap-2">
                {items.map((card) => (
                  <article
                    key={card.id}
                    draggable
                    onDragStart={() => setDragId(card.id)}
                    onDragEnd={() => setDragId(null)}
                    className={`cursor-grab rounded-md border border-border bg-card p-3 shadow-sm transition hover:shadow-md active:cursor-grabbing ${dragId === card.id ? "opacity-50" : ""}`}
                  >
                    <Link href={`/applications/${card.id}`} className="block font-medium leading-tight hover:underline">
                      {card.candidateName || "(Chưa rõ tên)"}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground" title={card.jobTitle}>
                      {card.jobTitle}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${scoreTone(card.score)}`}>
                        {card.score !== null ? `${card.score} điểm` : "Chưa chấm"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(card.createdAt).toLocaleDateString("vi-VN")}
                      </span>
                    </div>
                  </article>
                ))}
                {items.length === 0 && (
                  <p className="mt-6 text-center text-xs text-muted-foreground">Kéo thẻ vào đây</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
