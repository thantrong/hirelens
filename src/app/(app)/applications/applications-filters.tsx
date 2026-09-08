"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Search, X } from "lucide-react";
import {
  ApplicationStatusSchema,
  FitRecommendationSchema,
} from "@/domain/enums";
import { OperationalViewSchema } from "@/domain/operational-dashboard";

const STATUS_LABELS: Record<string, string> = {
  UPLOADED: "Đã tải lên",
  PARSED: "Đã phân tích",
  SCREENED: "Đã sàng lọc",
  SHORTLISTED: "Shortlist",
  INTERVIEW: "Phỏng vấn",
  REJECTED: "Từ chối",
  HOLD: "Tạm hoãn",
};

const REC_LABELS: Record<string, string> = {
  STRONG_FIT: "Phù hợp mạnh",
  POTENTIAL_FIT: "Có tiềm năng",
  NOT_FIT: "Không phù hợp",
  UNKNOWN: "Chưa đánh giá",
};

const OPERATIONAL_LABELS: Record<string, string> = {
  UNVIEWED: "Chưa xem",
  PROCESSING: "Đang xử lý",
  READY_FOR_REVIEW: "Sẵn sàng duyệt",
  FAILED: "Cần xử lý lỗi",
  SHORTLISTED: "Đã shortlist",
  INTERVIEW: "Phỏng vấn",
};

interface InitialFilters {
  jobId?: string;
  status?: string;
  recommendation?: string;
  operationalView?: string;
  search?: string;
  sort?: string;
}

export function ApplicationsFilters({
  jobs,
  initial,
}: {
  jobs: Array<{ id: string; title: string }>;
  initial: InitialFilters;
}) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(initial.search ?? "");

  // Auto-aply tim kiem voi debounce 300ms - khong can nhan Enter / nut Ap dung.
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchInput === (initial.search ?? "")) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      apply({ search: searchInput });
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  function apply(next: Partial<InitialFilters>) {
    const params = new URLSearchParams();
    const merged = { ...initial, ...next };
    if (merged.jobId) params.set("jobId", merged.jobId);
    if (merged.status) params.set("status", merged.status);
    if (merged.recommendation) params.set("recommendation", merged.recommendation);
    if (merged.operationalView) params.set("operationalView", merged.operationalView);
    if (merged.search) params.set("search", merged.search);
    if (merged.sort && merged.sort !== "SCORE") params.set("sort", merged.sort);
    router.push(`/applications?${params.toString()}`);
  }

  function clear() {
    setSearchInput("");
    router.push("/applications");
  }

  const hasFilter =
    initial.jobId ||
    initial.status ||
    initial.recommendation ||
    initial.operationalView ||
    searchInput;

  return (
    <details
      open={Boolean(hasFilter)}
      className="rounded-lg border border-border bg-card shadow-[0_1px_2px_rgba(24,35,33,0.03)]"
    >
      <summary className="flex cursor-pointer select-none items-center justify-between px-4 py-2.5 text-sm font-medium">
        <span>Bộ lọc hồ sơ</span>
        <span className="text-xs text-muted-foreground">
          {hasFilter ? "Đang lọc — bấm để chỉnh" : "Mở để lọc"}
        </span>
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply({ search: searchInput });
        }}
        className="grid gap-3 p-4 pt-0 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
      >
      <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
        <Label htmlFor="application-job-filter">Vị trí tuyển dụng</Label>
        <Select
          id="application-job-filter"
          value={initial.jobId ?? ""}
          onChange={(e) => apply({ jobId: e.target.value, search: searchInput })}
        >
          <option value="">Tất cả vị trí</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5 lg:col-span-3">
        <Label htmlFor="application-operational-filter">Nhóm vận hành</Label>
        <Select
          id="application-operational-filter"
          value={initial.operationalView ?? ""}
          onChange={(e) =>
            apply({ operationalView: e.target.value, search: searchInput })
          }
        >
          <option value="">Tất cả nhóm</option>
          {OperationalViewSchema.options.map((view) => (
            <option key={view} value={view}>
              {OPERATIONAL_LABELS[view]}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5 lg:col-span-2">
        <Label htmlFor="application-status-filter">Trạng thái</Label>
        <Select
          id="application-status-filter"
          value={initial.status ?? ""}
          onChange={(e) => apply({ status: e.target.value, search: searchInput })}
        >
          <option value="">Tất cả trạng thái</option>
          {ApplicationStatusSchema.options.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5 lg:col-span-2">
        <Label htmlFor="application-recommendation-filter">Khuyến nghị</Label>
        <Select
          id="application-recommendation-filter"
          value={initial.recommendation ?? ""}
          onChange={(e) => apply({ recommendation: e.target.value, search: searchInput })}
        >
          <option value="">Tất cả khuyến nghị</option>
          {FitRecommendationSchema.options.map((r) => (
            <option key={r} value={r}>{REC_LABELS[r]}</option>
          ))}
        </Select>
      </div>
      <div className="space-y-1.5 lg:col-span-2">
        <Label htmlFor="application-sort-filter">Sắp xếp</Label>
        <Select
          id="application-sort-filter"
          value={initial.sort ?? "SCORE"}
          onChange={(e) => apply({ sort: e.target.value, search: searchInput })}
        >
          <option value="SCORE">Điểm cao nhất</option>
          <option value="NEWEST">Mới nhất</option>
        </Select>
      </div>
      <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
        <Label htmlFor="application-search">Tìm kiếm</Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="application-search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tên hoặc email ứng viên"
            className="pl-9"
          />
        </div>
      </div>
      <div className="flex gap-2 sm:col-span-2 lg:col-span-12 lg:justify-end">
        {hasFilter && (
          <Button type="button" variant="ghost" size="sm" onClick={clear} className="text-muted-foreground">
            <X className="size-4" /> Xóa lọc
          </Button>
        )}
        <Button type="submit" size="sm">
          <Search className="size-4" /> Áp dụng
        </Button>
      </div>
    </form>
    </details>
  );
}
