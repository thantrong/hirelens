import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { retryOutboundEmailForUser } from "@/services/outbound-email.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/emails/:id/retry - gui lai mail that bai (RBAC theo ho so).
export async function POST(_req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const result = await retryOutboundEmailForUser(id, user);
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (e) {
    return handleServiceError(e);
  }
}
