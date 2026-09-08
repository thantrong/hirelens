import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { InboundViewSchema } from "@/domain/inbound-email";
import { listInboundEmails } from "@/services/inbound-email.service";

export async function GET(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const view = InboundViewSchema.parse(
      req.nextUrl.searchParams.get("view") ?? "UNMATCHED",
    );
    return NextResponse.json({ items: await listInboundEmails(user, view) });
  } catch (error) {
    return handleServiceError(error);
  }
}
