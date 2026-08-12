import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { setJobStatus } from "@/services/job.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const body = (await req.json()) as { status?: string };
    if (body.status !== "OPEN" && body.status !== "CLOSED") {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    const job = await setJobStatus(id, user, body.status);
    return NextResponse.json({ job });
  } catch (e) {
    return handleServiceError(e);
  }
}
