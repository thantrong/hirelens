"use client";

// Doc draft JD (tu nhap nhanh) trong sessionStorage 1 lan khi mount roi
// dien san JobForm. Khong co draft -> form trang nhu cu.
import { useMemo } from "react";
import { JobForm, type JobFormInitial } from "./job-form";
import { JD_DRAFT_STORAGE_KEY } from "./jd-import-dialog";

export function NewJobClient() {
  const initial = useMemo<JobFormInitial | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const raw = sessionStorage.getItem(JD_DRAFT_STORAGE_KEY);
    if (!raw) return undefined;
    sessionStorage.removeItem(JD_DRAFT_STORAGE_KEY);
    try {
      const parsed = JSON.parse(raw) as JobFormInitial;
      return parsed && typeof parsed === "object" ? parsed : undefined;
    } catch {
      return undefined;
    }
  }, []);

  return <JobForm initial={initial} mode="create" />;
}
