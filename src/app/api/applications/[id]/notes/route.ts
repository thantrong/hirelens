import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { addNote } from "@/services/application.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/applications/:id/notes  body: { content }
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const body = (await req.json()) as { content?: string };
    const note = await addNote(id, user, body.content ?? "");
    return NextResponse.json({ note }, { status: 201 });
  } catch (e) {
    return handleServiceError(e);
  }
}
