import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { syncInboundEmails } from "@/services/inbound-email.service";
import { scheduleLocalDrain } from "@/infrastructure/queue/job-runner";

export async function POST() {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await syncInboundEmails(user);
    scheduleLocalDrain();
    return NextResponse.json(result);
  } catch (error) {
    return handleServiceError(error);
  }
}
