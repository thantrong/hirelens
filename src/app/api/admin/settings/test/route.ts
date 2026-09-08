// POST /api/admin/settings/test - kiem tra ket noi that (ADMIN only).
// Body: { target: "ai" | "gmail" }. Goi truc tiep endpoint provider de xac nhan
// khoa hop le; khong chay pipeline AI, khong doc/gui email that.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import {
  testAiConnection,
  testGmailConnection,
} from "@/services/system-settings.service";
import { z } from "zod";

const TestRequestSchema = z.object({
  target: z.enum(["ai", "gmail"]),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  let raw: unknown = {};
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }
  const parsed = TestRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const result =
      parsed.data.target === "ai"
        ? await testAiConnection()
        : await testGmailConnection();
    return NextResponse.json(result);
  } catch (error) {
    return handleServiceError(error);
  }
}
