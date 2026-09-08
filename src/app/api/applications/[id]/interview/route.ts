import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import {
  cancelInterviewForUser,
  getInterviewForUser,
  scheduleInterviewForUser,
} from "@/services/interview.service";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/applications/:id/interview - lich hien hanh cua ho so.
export async function GET(_req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const schedule = await getInterviewForUser(id, user);
    return NextResponse.json({ schedule });
  } catch (e) {
    return handleServiceError(e);
  }
}

// POST /api/applications/:id/interview - dat lich / doi lich.
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const body = await req.json();
    const result = await scheduleInterviewForUser(id, user, body);
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return handleServiceError(e);
  }
}

// PATCH /api/applications/:id/interview - huy lich.
export async function PATCH(_req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const result = await cancelInterviewForUser(id, user);
    return NextResponse.json(result);
  } catch (e) {
    return handleServiceError(e);
  }
}
