import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { updateEmailIdentity } from "@/services/email-settings.service";

export async function PATCH(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const settings = await updateEmailIdentity(user, await req.json());
    return NextResponse.json({ settings });
  } catch (error) {
    return handleServiceError(error);
  }
}
