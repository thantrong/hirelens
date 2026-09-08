import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { confirmRecruitmentEmail } from "@/services/outbound-email.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/applications/:id/email/confirm  body: { type, confirmed: true }
// Explicit second step: revalidates business rules, snapshots, persists durable
// job atomically. Idempotent: repeated clicks/requests -> 1 send.
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const body = await req.json();
    const result = await confirmRecruitmentEmail(id, user, body);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return handleServiceError(e);
  }
}