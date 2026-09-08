// POST /api/admin/queue/drain
// Drain durable queue theo batch - cho local demo/cron. ADMIN-only (auth), tuyet
// doi khong expose worker endpoint khong co auth. Body optional:
//   { limit?: number, concurrency?: number, types?: QueueJobType[] }
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { runDrainOnce } from "@/infrastructure/queue/job-runner";
import { QueueJobTypeSchema } from "@/domain/enums";
import { z } from "zod";

const DrainRequestSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  concurrency: z.number().int().min(1).max(10).optional(),
  types: z.array(QueueJobTypeSchema).min(1).optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  let raw: unknown = {};
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }
  const parsed = DrainRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  const stats = await runDrainOnce({
    limit: parsed.data.limit,
    concurrency: parsed.data.concurrency,
    types: parsed.data.types,
  });
  return NextResponse.json({ ok: true, ...stats });
}