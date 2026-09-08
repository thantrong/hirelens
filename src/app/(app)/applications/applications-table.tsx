"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ScanSearch,
  Trash2,
  X,
} from "lucide-react";
import {
  ApplicationStatusBadge,
  RecommendationBadge,
} from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type {
  ApplicationStatus,
  FitRecommendation,
} from "@/domain/enums";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ApplicationRow = {
  id: string;
  candidateName: string;
  candidateEmail: string | null;
  jobTitle: string;
  status: ApplicationStatus;
  recommendation: FitRecommendation;
  score: number | null;
  createdAt: string;
};

type BulkAction = "DELETE" | "REPARSE" | "REEVALUATE";
type Notice = { kind: "progress" | "success" | "error"; text: string };

const ACTION_LABELS: Record<BulkAction, string> = {
  DELETE: "Xóa hồ sơ",
  REPARSE: "Phân tích và đánh giá lại",
  REEVALUATE: "Đánh giá lại",
};

export function ApplicationsTable({ items }: { items: ApplicationRow[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState<BulkAction | null>(null);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  const partlySelected = selected.size > 0 && !allSelected;
  const selectedItems = items.filter((item) => selected.has(item.id));
  const canReparseSelection =
    selectedItems.length > 0 &&
    selectedItems.every((item) =>
      ["UPLOADED", "PARSED", "SCREENED"].includes(item.status),
    );

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = partlySelected;
  }, [partlySelected]);

  useEffect(() => {
    if (!notice || notice.kind !== "success") return;
    const timeout = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(ids));
  }

  async function run(action: BulkAction) {
    const selectedIds = ids.filter((id) => selected.has(id));
    if (selectedIds.length === 0) return;
    if (
      action === "DELETE" &&
      !window.confirm(`Xóa vĩnh viễn ${selectedIds.length} hồ sơ đã chọn?`)
    ) {
      return;
    }

    setRunning(action);
    setProgress(0);
    setNotice({
      kind: "progress",
      text: `${ACTION_LABELS[action]}: 0/${selectedIds.length}`,
    });
    let succeeded = 0;
    let completed = 0;
    const errors: string[] = [];

    for (const id of selectedIds) {
      try {
        await requestAction(id, action);
        succeeded += 1;
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Thao tác thất bại");
      } finally {
        completed += 1;
        setProgress(completed);
        setNotice({
          kind: "progress",
          text: `${ACTION_LABELS[action]}: ${completed}/${selectedIds.length}`,
        });
      }
    }

    setRunning(null);
    setSelected(new Set());
    setNotice({
      kind: errors.length > 0 ? "error" : "success",
      text:
        errors.length > 0
          ? `${ACTION_LABELS[action]} hoàn tất ${succeeded}/${selectedIds.length}; ${errors.length} hồ sơ lỗi.`
          : `${ACTION_LABELS[action]} thành công cho ${succeeded} hồ sơ.`,
    });
    router.refresh();
  }

  return (
    <div>
      <div className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/35 px-3 py-2 sm:min-h-14 sm:px-4">
        <p className="text-sm font-medium">
          Đã chọn {selected.size} hồ sơ
          {running ? ` · đang xử lý ${progress}/${selected.size}` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={running !== null || !canReparseSelection}
            onClick={() => run("REPARSE")}
            title={canReparseSelection ? undefined : "Không thể phân tích lại hồ sơ đã có quyết định tuyển dụng"}
          >
            {running === "REPARSE" ? <Loader2 className="size-4 animate-spin" /> : <ScanSearch className="size-4" />}
            Phân tích và đánh giá lại
          </Button>
          <Button size="sm" variant="outline" disabled={running !== null || selected.size === 0} onClick={() => run("REEVALUATE")}>
            {running === "REEVALUATE" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Đánh giá lại
          </Button>
          <Button size="sm" variant="danger" disabled={running !== null || selected.size === 0} onClick={() => run("DELETE")}>
            {running === "DELETE" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            Xóa
          </Button>
        </div>
      </div>

      <Table className="min-w-[900px] rounded-none border-0" containerClassName="rounded-none border-0">
        <TableHeader>
          <TableRow>
            <TableHead className="sticky left-0 z-10 w-12 bg-muted px-0 text-center">
              <label className="inline-flex size-11 cursor-pointer items-center justify-center" title="Chọn tất cả hồ sơ">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  disabled={running !== null}
                  aria-label="Chọn tất cả hồ sơ trên trang"
                  aria-checked={partlySelected ? "mixed" : allSelected}
                  className="size-[18px] cursor-pointer accent-primary"
                />
              </label>
            </TableHead>
            <TableHead>Ứng viên</TableHead>
            <TableHead>Vị trí</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>Khuyến nghị</TableHead>
            <TableHead className="text-right">Điểm ↓</TableHead>
            <TableHead>Ngày nộp</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((app) => (
            <TableRow key={app.id} className={selected.has(app.id) ? "bg-primary/5 shadow-[inset_3px_0_0_var(--primary)]" : undefined}>
              <TableCell className="sticky left-0 z-[1] w-12 bg-inherit px-0 text-center">
                <label className="inline-flex size-11 cursor-pointer items-center justify-center" title={`Chọn hồ sơ ${app.candidateName}`}>
                  <input
                    type="checkbox"
                    checked={selected.has(app.id)}
                    onChange={() => toggle(app.id)}
                    disabled={running !== null}
                    aria-label={`Chọn hồ sơ ${app.candidateName}`}
                    className="size-[18px] cursor-pointer accent-primary"
                  />
                </label>
              </TableCell>
              <TableCell>
                <Link href={`/applications/${app.id}`} className="font-medium hover:underline">
                  {app.candidateName}
                </Link>
                {app.candidateEmail && <p className="text-xs text-muted-foreground">{app.candidateEmail}</p>}
              </TableCell>
              <TableCell className="text-muted-foreground">{app.jobTitle}</TableCell>
              <TableCell><ApplicationStatusBadge status={app.status} /></TableCell>
              <TableCell><RecommendationBadge recommendation={app.recommendation} /></TableCell>
              <TableCell className="text-right">
                <ScoreBar score={app.score} />
              </TableCell>
              <TableCell className="text-muted-foreground">
                {new Date(app.createdAt).toLocaleDateString("vi-VN")}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 z-50 flex max-w-sm items-start gap-3 rounded-md border px-4 py-3 text-sm shadow-lg sm:bottom-5 sm:left-auto sm:right-5 ${
            notice.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : notice.kind === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-border bg-card text-foreground"
          }`}
        >
          {notice.kind === "progress" && <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />}
          {notice.kind === "success" && <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}
          {notice.kind === "error" && <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
          <span className="leading-relaxed">{notice.text}</span>
          {notice.kind !== "progress" && (
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Đóng thông báo"
              className="-m-2 ml-auto inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

async function requestAction(id: string, action: BulkAction): Promise<void> {
  if (action === "DELETE") {
    await request(`/api/applications/${id}`, { method: "DELETE" });
    return;
  }
  if (action === "REPARSE") {
    await request(`/api/applications/${id}/parse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: true }),
    });
    await request(`/api/applications/${id}/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: true }),
    });
    return;
  }
  await request(`/api/applications/${id}/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ force: true }),
  });
}

async function request(url: string, init: RequestInit): Promise<void> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.message ?? data?.error ?? "Thao tác thất bại");
  }
}

// Thanh diem mau sac: doc nhanh muc phu hop ma khong can doc so.
// >= 75 xanh (tot), 60-74 vang (tiem nang), < 60 do (chua phu hop).
function scoreTone(score: number): { bar: string; text: string } {
  if (score >= 75) return { bar: "bg-emerald-500", text: "text-emerald-700" };
  if (score >= 60) return { bar: "bg-amber-500", text: "text-amber-700" };
  return { bar: "bg-red-400", text: "text-red-600" };
}

function ScoreBar({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="text-muted-foreground">—</span>;
  }
  const tone = scoreTone(score);
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:block" aria-hidden="true">
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${clamped}%` }} />
      </div>
      <span className={`font-semibold tabular-nums ${tone.text}`}>{score}</span>
    </div>
  );
}

