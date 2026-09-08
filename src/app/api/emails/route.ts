import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import {
  listAllOutboundEmailsForUser,
  OutboundEmailListQuerySchema,
} from "@/services/outbound-email.service";
import { handleServiceError } from "@/lib/api";

// GET /api/emails?status=&q=&page= - danh sach mail da gui (co RBAC).
export async function GET(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const sp = req.nextUrl.searchParams;
    const query = OutboundEmailListQuerySchema.parse({
      status: sp.get("status") ?? undefined,
      q: sp.get("q") ?? undefined,
      page: sp.get("page") ?? undefined,
    });
    const result = await listAllOutboundEmailsForUser(user, query);
    return NextResponse.json(result);
  } catch (e) {
    return handleServiceError(e);
  }
}
