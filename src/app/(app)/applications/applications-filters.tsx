"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Search, X } from "lucide-react";
import {
  ApplicationStatusSchema,
  FitRecommendationSchema,
} from "@/domain/enums";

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

interface InitialFilters {
  jobId?: string;
  status?: string;
  recommendation?: string;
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

  function apply(next: Partial<InitialFilters>) {
    const params = new URLSearchParams();
    const merged = { ...initial, ...next };
    if (merged.jobId) params.set("jobId", merged.jobId);
    if (merged.status) params.set("status", merged.status);
    if (merged.recommendation) params.set("recommendation", merged.recommendation);
    if (merged.search) params.set("search", merged.search);
    if (merged.sort && merged.sort !== "SCORE") params.set("sort", merged.sort);
    router.push(`/applications?${params.toString()}`);
  }

  function clear() {
    setSearchInput("");
    router.push("/applications");
  }

  const hasFilter =
    initial.jobId || initial.status || initial.recommendation || searchInput;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply({ search: searchInput });
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <Select
        value={initial.jobId ?? ""}
        onChange={(e) => apply({ jobId: e.target.value })}
        className="w-56"
      >
        <option value="">Tất cả vị trí</option>
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.title}
          </option>
        ))}
      </Select>
      <Select
        value={initial.status ?? ""}
        onChange={(e) => apply({ status: e.target.value })}
        className="w-40"
      >
        <option value="">Tất cả trạng thái</option>
        {ApplicationStatusSchema.options.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </Select>
      <Select
        value={initial.recommendation ?? ""}
        onChange={(e) => apply({ recommendation: e.target.value })}
        className="w-44"
      >
        <option value="">Tất cả khuyến nghị</option>
        {FitRecommendationSchema.options.map((r) => (
          <option key={r} value={r}>
            {REC_LABELS[r]}
          </option>
        ))}
      </Select>
      <Select
        value={initial.sort ?? "SCORE"}
        onChange={(e) => apply({ sort: e.target.value })}
        className="w-36"
      >
        <option value="SCORE">Xếp theo điểm</option>
        <option value="NEWEST">Mới nhất</option>
      </Select>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tìm ứng viên..."
          className="w-52 pl-9"
        />
      </div>
      <Button type="submit" variant="outline" size="sm">
        Lọc
      </Button>
      {hasFilter && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={clear}
          className="text-muted-foreground"
        >
          <X className="size-3.5" /> Xóa lọc
        </Button>
      )}
    </form>
  );
}
