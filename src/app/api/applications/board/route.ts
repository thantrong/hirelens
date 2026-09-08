import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { listBoardApplications } from "@/services/application.service";

// GET /api/applications/board - du lieu nhe cho kanban pipeline.
export async function GET() {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const cards = await listBoardApplications(user);
    return NextResponse.json({ cards });
  } catch (e) {
    return handleServiceError(e);
  }
}
