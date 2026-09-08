import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import {
  deleteApplicationForUser,
  getApplicationForUser,
} from "@/services/application.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const app = await getApplicationForUser(id, user);
  if (!app) return NextResponse.json({ error: "APP_NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ application: app });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const result = await deleteApplicationForUser(id, user);
    return NextResponse.json(result);
  } catch (error) {
    return handleServiceError(error);
  }
}
