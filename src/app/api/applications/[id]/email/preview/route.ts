import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { previewRecruitmentEmail } from "@/services/outbound-email.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/applications/:id/email/preview  body: { type }
// Read-only: render deterministic preview, khong persist send attempt, khong enqueue.
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const body = await req.json();
    const preview = await previewRecruitmentEmail(id, user, body);
    return NextResponse.json({ preview }, { status: 200 });
  } catch (e) {
    return handleServiceError(e);
  }
}