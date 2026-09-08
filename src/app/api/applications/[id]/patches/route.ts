// POST /api/applications/[id]/patches
// Body: { evaluationId, patchId, action: "apply" | "reject" }
// HR xac nhan / bo qua mot Candidate patch NEEDS_REVIEW (Phase 4).
// RBAC: ADMIN hoac owner Job. Neu apply -> ghi field vao Candidate (neu con trong).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { handleServiceError } from "@/lib/api";
import { reviewCandidatePatch } from "@/services/candidate-patch.service";
import { z } from "zod";

const PatchRequestSchema = z.object({
  evaluationId: z.string().min(1),
  patchId: z.number().int().nonnegative(),
  action: z.enum(["apply", "reject"]),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }
  const parsed = PatchRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const result = await reviewCandidatePatch({
      applicationId: id,
      evaluationId: parsed.data.evaluationId,
      patchId: parsed.data.patchId,
      action: parsed.data.action,
      user,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } catch (e) {
    return handleServiceError(e);
  }
}
