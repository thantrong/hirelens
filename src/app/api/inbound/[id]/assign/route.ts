import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { assignInboundEmail } from "@/services/inbound-email.service";
import { scheduleLocalDrain } from "@/infrastructure/queue/job-runner";

const AssignSchema = z.object({ jobId: z.string().min(1).max(100) });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [{ id }, body] = await Promise.all([context.params, req.json()]);
    const input = AssignSchema.parse(body);
    const result = await assignInboundEmail(id, input.jobId, user);
    scheduleLocalDrain();
    return NextResponse.json(result);
  } catch (error) {
    return handleServiceError(error);
  }
}
