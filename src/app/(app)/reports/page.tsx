import Link from "next/link";
import { requireUser } from "@/lib/session";
import {
  computeFunnel,
  ReportRangeSchema,
} from "@/services/report.service";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 29 * 24 * 3600_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(from), to: iso(to) };
}

// Trang bao cao funnel - xem truc tiep, in ra PDF qua hop thoai In cua trinh duyet.
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const def = defaultRange();
  const get = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]);

  const parsed = ReportRangeSchema.safeParse({ from: get("from"), to: get("to") });
  if (!parsed.success) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Báo cáo tuyển dụng</h1>
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Khoảng thời gian không hợp lệ. Vui lòng dùng định dạng YYYY-MM-DD.
        </p>
      </div>
    );
  }

  const report = await computeFunnel(user, parsed.data);
  const fmt = (d: Date) =>
    d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

  const totals: { label: string; value: number }[] = [
    { label: "Tin tuyển dụng", value: report.totals.jobs },
    { label: "Hồ sơ nhận mới", value: report.totals.received },
    { label: "Đọc CV thành công", value: report.totals.parsed },
    { label: "AI đã chấm điểm", value: report.totals.aiScored },
    { label: "Shortlist", value: report.totals.shortlisted },
    { label: "Phỏng vấn", value: report.totals.interviewed },
    { label: "Từ chối", value: report.totals.rejected },
    { label: "Tạm hoãn", value: report.totals.hold },
  ];
  const maxDay = Math.max(1, ...report.byDay.map((d) => d.received));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <p className="text-xs font-semibold uppercase text-primary">Báo cáo</p>
          <h1 className="text-2xl font-bold">Funnel tuyển dụng</h1>
        </div>
        <form className="flex flex-wrap items-end gap-2" action="/reports" method="get">
          <label className="block text-xs">
            <span className="mb-1 block font-medium">Từ ngày</span>
            <input type="date" name="from" defaultValue={get("from") ?? def.from} className="rounded-md border border-border bg-card px-2 py-1.5 text-sm" />
          </label>
          <label className="block text-xs">
            <span className="mb-1 block font-medium">Đến ngày</span>
            <input type="date" name="to" defaultValue={get("to") ?? def.to} className="rounded-md border border-border bg-card px-2 py-1.5 text-sm" />
          </label>
          <button type="submit" className="rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted/60">
            Áp dụng
          </button>
          <a
            href={`/api/reports/export?from=${get("from") ?? def.from}&to=${get("to") ?? def.to}`}
            className="rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted/60"
          >
            ⬇️ Tải CSV
          </a>
        </form>
        <PrintButton />
      </div>

      <p className="text-sm text-muted-foreground">
        Kỳ báo cáo: <strong>{fmt(report.from)}</strong> → <strong>{fmt(report.to)}</strong>
      </p>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {totals.map((t) => (
          <div key={t.label} className="rounded-lg border border-border bg-card p-4">
            <p className="text-2xl font-bold tabular-nums">{t.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t.label}</p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 font-semibold">Hồ sơ theo vị trí</h2>
        {report.byJob.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có hồ sơ trong kỳ.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2">Vị trí</th>
                <th className="py-2 text-right">Hồ sơ nhận</th>
                <th className="py-2 text-right">Điểm AI TB</th>
              </tr>
            </thead>
            <tbody>
              {report.byJob.map((j) => (
                <tr key={j.jobTitle} className="border-b last:border-0">
                  <td className="py-2">{j.jobTitle}</td>
                  <td className="py-2 text-right tabular-nums">{j.received}</td>
                  <td className="py-2 text-right tabular-nums">{j.avgScore ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-3 font-semibold">Hồ sơ nhận mới theo ngày</h2>
        {report.byDay.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có dữ liệu.</p>
        ) : (
          <div className="flex h-32 items-end gap-1">
            {report.byDay.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <div
                  title={`${d.day}: ${d.received}`}
                  className="w-full rounded-t bg-primary/70"
                  style={{ height: `${Math.max(4, (d.received / maxDay) * 100)}%` }}
                />
                <span className="hidden text-[10px] text-muted-foreground sm:block">
                  {d.day.slice(8)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="text-xs text-muted-foreground print:hidden">
        Mẹo: bấm “In / Lưu PDF” rồi chọn “Save as PDF” trong hộp thoại in để lưu báo cáo.
        <Link href="/applications" className="ml-2 underline">← Về danh sách hồ sơ</Link>
      </p>
    </div>
  );
}
