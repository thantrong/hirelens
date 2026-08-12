"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Search, X } from "lucide-react";

export function JobFilters({
  initialStatus,
  initialSearch,
}: {
  initialStatus: string;
  initialSearch: string;
}) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(initialSearch);

  function apply({ status, search }: { status?: string; search?: string }) {
    const params = new URLSearchParams();
    const s = search ?? searchInput;
    const st = status ?? initialStatus;
    if (s) params.set("search", s);
    if (st) params.set("status", st);
    router.push(`/jobs?${params.toString()}`);
  }

  function clear() {
    setSearchInput("");
    router.push("/jobs");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply({});
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tìm theo tiêu đề, phòng ban..."
          className="w-64 pl-9"
        />
      </div>
      <Select
        value={initialStatus}
        onChange={(e) => apply({ status: e.target.value })}
        className="w-44"
      >
        <option value="">Tất cả trạng thái</option>
        <option value="OPEN">Đang tuyển</option>
        <option value="CLOSED">Đã đóng</option>
      </Select>
      <Button type="submit" variant="outline" size="sm">
        Lọc
      </Button>
      {(searchInput || initialStatus) && (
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
