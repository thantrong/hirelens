import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { getApplicationForUser } from "@/services/application.service";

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
