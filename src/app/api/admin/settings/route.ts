// GET   /api/admin/settings  - xem cau hinh tich hop (mask secret) - ADMIN only
// PUT   /api/admin/settings  - luu cau hinh (AI / Gmail / cong ty) - ADMIN only
// DELETE /api/admin/settings - xoa key khoi DB (tro ve env) - ADMIN only
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import {
  deleteSystemSettings,
  getSystemSettingsView,
  saveSystemSettings,
} from "@/services/system-settings.service";

async function requireAdmin() {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (user.role !== "ADMIN") {
    return { error: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  try {
    const view = await getSystemSettingsView();
    return NextResponse.json({ settings: view });
  } catch (error) {
    return handleServiceError(error);
  }
}

export async function PUT(req: NextRequest) {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  try {
    const view = await saveSystemSettings(guard.user, await req.json());
    return NextResponse.json({ settings: view });
  } catch (error) {
    return handleServiceError(error);
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  try {
    const body = (await req.json()) as { keys?: unknown };
    const keys = Array.isArray(body.keys)
      ? body.keys.filter((k): k is string => typeof k === "string")
      : [];
    const view = await deleteSystemSettings(guard.user, keys);
    return NextResponse.json({ settings: view });
  } catch (error) {
    return handleServiceError(error);
  }
}
