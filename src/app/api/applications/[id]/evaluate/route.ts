// POST /api/applications/[id]/evaluate
// Body: { force?: boolean } - chay / danh gia lai AI (Phase 4).
// RBAC: ADMIN hoac owner cua Job. Khong tra raw provider payload.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { runEvaluation } from "@/services/evaluation.service";
import { handleServiceError } from "@/lib/api";
import { z } from "zod";

const EvaluateRequestSchema = z.object({ force: z.boolean().optional() });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let raw: unknown = {};
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }
  const parsed = EvaluateRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const result = await runEvaluation(id, {
      force: parsed.data.force ?? false,
      user,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, message: result.message },
        { status: 422 },
      );
    }
    const payload: Record<string, unknown> = {
      evaluationId: result.evaluationId,
      status: result.status,
    };
    if ("score" in result && result.score !== undefined)
      payload.score = result.score;
    if ("recommendation" in result)
      payload.recommendation = result.recommendation;
    if ("warnings" in result) payload.warnings = result.warnings;
    if ("message" in result) payload.message = result.message;
    return NextResponse.json(payload);
  } catch (e) {
    return handleServiceError(e);
  }
}
