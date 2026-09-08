// Bao cao funnel tuyen dung theo khoang thoi gian.
// - computeFunnel: tong hop counter + phan bo theo vi tri va theo ngay.
// - funnelToCsv: xuat CSV co BOM de mo truc tiep bang Excel.
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import type { AuthContext } from "@/services/job.service";

export const ReportRangeSchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
});
export type ReportRange = z.infer<typeof ReportRangeSchema>;

function scope(user: AuthContext) {
  return user.role === "ADMIN" ? {} : { createdById: user.id };
}

function appScope(user: AuthContext) {
  return user.role === "ADMIN" ? {} : { job: { createdById: user.id } };
}

export interface FunnelByJob {
  jobTitle: string;
  received: number;
  avgScore: number | null;
}

export interface FunnelReport {
  from: Date;
  to: Date;
  totals: {
    jobs: number;
    received: number;
    parsed: number;
    aiScored: number;
    shortlisted: number;
    interviewed: number;
    rejected: number;
    hold: number;
  };
  byJob: FunnelByJob[];
  byDay: { day: string; received: number }[];
}

export async function computeFunnel(
  user: AuthContext,
  range: ReportRange,
): Promise<FunnelReport> {
  // "to" la cuoi ngay ( inclusive ) -> +1 ngay khi so sanh createdAt < .
  const toExcl = new Date(range.to.getTime() + 24 * 3600_000);
  const createdInRange = {
    ...appScope(user),
    createdAt: { gte: range.from, lt: toExcl },
  };

  const [jobs, statusGroups, recGroups, byJobRaw, appsIn] = await Promise.all([
    prisma.job.count({ where: { ...scope(user), createdAt: { lt: toExcl } } }),
    prisma.application.groupBy({ by: ["status"], where: createdInRange, _count: true }),
    prisma.application.groupBy({
      by: ["currentRecommendation"],
      where: createdInRange,
      _count: true,
    }),
    prisma.application.groupBy({
      by: ["jobId"],
      where: createdInRange,
      _count: true,
      _avg: { currentScore: true },
    }),
    prisma.application.findMany({
      where: createdInRange,
      select: { createdAt: true },
    }),
  ]);

  const statusCount = (status: string) =>
    statusGroups.find((g) => g.status === status)?._count ?? 0;
  const recCount = (rec: string) =>
    recGroups.find((g) => g.currentRecommendation === rec)?._count ?? 0;

  // Ten vi tri cho tung jobId (1 query nho).
  const jobIds = byJobRaw.map((g) => g.jobId);
  const jobRows = await prisma.job.findMany({
    where: { id: { in: jobIds } },
    select: { id: true, title: true },
  });
  const titleOf = new Map(jobRows.map((j) => [j.id, j.title]));

  const byJob: FunnelByJob[] = byJobRaw
    .map((g) => ({
      jobTitle: titleOf.get(g.jobId) ?? g.jobId,
      received: g._count,
      avgScore:
        g._avg.currentScore === null || g._avg.currentScore === undefined
          ? null
          : Math.round(g._avg.currentScore),
    }))
    .sort((a, b) => b.received - a.received);

  // Bucket theo ngay (Asia/Ho_Chi_Minh) trong JS - du nhe voi MVP scale.
  const dayFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric", month: "2-digit", day: "2-digit",
  });
  const dayMap = new Map<string, number>();
  for (const app of appsIn) {
    const key = dayFmt.format(app.createdAt);
    dayMap.set(key, (dayMap.get(key) ?? 0) + 1);
  }
  const byDay = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, received]) => ({ day, received }));

  return {
    from: range.from,
    to: range.to,
    totals: {
      jobs,
      received: appsIn.length,
      parsed: statusCount("PARSED") + statusCount("SCREENED"),
      aiScored: recCount("FIT") + recCount("UNFIT") + recCount("UNKNOWN"),
      shortlisted: statusCount("SHORTLISTED"),
      interviewed: statusCount("INTERVIEW"),
      rejected: statusCount("REJECTED"),
      hold: statusCount("HOLD"),
    },
    byJob,
    byDay,
  };
}

function csvCell(value: string | number | null): string {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function csvRow(cells: (string | number | null)[]): string {
  return cells.map(csvCell).join(",");
}

export function funnelToCsv(report: FunnelReport): string {
  const lines: string[] = [];
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  lines.push(csvRow([`Bao cao tuyen dung ${fmt(report.from)} -> ${fmt(report.to)}`]));
  lines.push("");
  lines.push(csvRow(["Chi tieu", "Gia tri"]));
  lines.push(csvRow(["Tin tuyen dung", report.totals.jobs]));
  lines.push(csvRow(["Ho so nhan moi", report.totals.received]));
  lines.push(csvRow(["Doc CV thanh cong", report.totals.parsed]));
  lines.push(csvRow(["AI da cham diem", report.totals.aiScored]));
  lines.push(csvRow(["Shortlist", report.totals.shortlisted]));
  lines.push(csvRow(["Phong van", report.totals.interviewed]));
  lines.push(csvRow(["Tu choi", report.totals.rejected]));
  lines.push(csvRow(["Tam hoan", report.totals.hold]));
  lines.push("");
  lines.push(csvRow(["Vi tri", "Ho so nhan", "Diem AI TB"]));
  for (const job of report.byJob) {
    lines.push(csvRow([job.jobTitle, job.received, job.avgScore]));
  }
  lines.push("");
  lines.push(csvRow(["Ngay", "Ho so nhan moi"]));
  for (const day of report.byDay) {
    lines.push(csvRow([day.day, day.received]));
  }
  // BOM de Excel hien dung tieng Viet dung UTF-8.
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
