import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { saveRecruiterEmailTemplate } from "@/services/email-settings.service";

export async function POST(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const template = await saveRecruiterEmailTemplate(user, await req.json());
    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    return handleServiceError(error);
  }
}
