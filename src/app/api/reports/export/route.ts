import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import {
  computeFunnel,
  funnelToCsv,
  ReportRangeSchema,
} from "@/services/report.service";

// GET /api/reports/export?from=YYYY-MM-DD&to=YYYY-MM-DD -> tai CSV (UTF-8 BOM).
export async function GET(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const parsed = ReportRangeSchema.safeParse({
      from: req.nextUrl.searchParams.get("from") ?? undefined,
      to: req.nextUrl.searchParams.get("to") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "INVALID_RANGE", message: "Khoang thoi gian khong hop le (from <= to, dinh dang YYYY-MM-DD)." },
        { status: 400 },
      );
    }
    const report = await computeFunnel(user, parsed.data);
    const csv = funnelToCsv(report);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="hirelens-funnel-${parsed.data.from.toISOString().slice(0, 10)}_${parsed.data.to.toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (e) {
    return handleServiceError(e);
  }
}
