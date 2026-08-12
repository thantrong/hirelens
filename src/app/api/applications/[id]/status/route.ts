import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { transitionApplicationStatus } from "@/services/application.service";
import { ApplicationStatusSchema } from "@/domain/enums";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/applications/:id/status  body: { status }
// P1.2: Chi HR transition. actor KHONG duoc nhan tu client - luon la "hr".
// System transition (UPLOADED->PARSED->SCREENED) chi goi tu internal workflow.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const body = (await req.json()) as { status?: string };
    const parsed = ApplicationStatusSchema.parse(body.status ?? "");
    const app = await transitionApplicationStatus(id, user, parsed);
    return NextResponse.json({ application: app });
  } catch (e) {
    return handleServiceError(e);
  }
}
