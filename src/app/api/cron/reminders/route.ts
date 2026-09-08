import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { runDueInterviewReminders } from "@/services/interview.service";

// POST /api/cron/reminders - quet va gui email nhac lich phong van den han.
// Xac thuc 1 trong 2 kenh:
//   1. Session ADMIN (thu cong tu UI)
//   2. Header x-cron-secret khop env CRON_SECRET (scheduler ngoai: Vercel Cron, crontab...)
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const provided = req.headers.get("x-cron-secret");
  let authorized = Boolean(secret) && provided === secret;
  if (!authorized) {
    const session = await auth();
    const user = getAuthContext(session);
    authorized = user?.role === "ADMIN";
  }
  if (!authorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await runDueInterviewReminders();
  return NextResponse.json({ ok: true, ...result });
}
