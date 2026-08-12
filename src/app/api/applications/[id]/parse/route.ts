// POST /api/applications/[id]/parse
// Retry thuc phan tich CV (Phase 3). Chi chay o system status (UPLOADED/PARSED).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { parseResume } from "@/services/parse.service";
import { handleServiceError } from "@/lib/api";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const result = await parseResume(id, user);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, message: result.message },
        { status: 422 },
      );
    }
    return NextResponse.json(result);
  } catch (e) {
    return handleServiceError(e);
  }
}
