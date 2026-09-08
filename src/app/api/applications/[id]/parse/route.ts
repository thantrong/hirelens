// POST /api/applications/[id]/parse
// Retry thuc phan tich CV (Phase 3). Chi chay o system status (UPLOADED/PARSED).
// Parse success -> enqueue EVALUATE_APPLICATION durably (Phase 5.2), khong chay
// AI inline tai day. REJECTED (HR decision da chot) khong cho parse lai.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { parseResume } from "@/services/parse.service";
import { enqueueAiEvaluation } from "@/infrastructure/queue/job-queue";
import { handleServiceError } from "@/lib/api";
import { z } from "zod";

const ParseRequestSchema = z.object({ force: z.boolean().optional() });

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const text = await req.text();
    let raw: unknown = {};
    try {
      raw = text ? JSON.parse(text) : {};
    } catch {
      return NextResponse.json(
        { error: "INVALID_BODY", message: "Yêu cầu không hợp lệ." },
        { status: 400 },
      );
    }
    const body = ParseRequestSchema.parse(raw);
    const result = await parseResume(id, user, {
      force: body.force ?? false,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, message: result.message },
        { status: 422 },
      );
    }
    // Parse success -> enqueue evaluation durably (reuse neu cung content).
    const evaluationJob = await enqueueAiEvaluation(id);
    return NextResponse.json({
      ...result,
      pipeline: {
        evaluation: "QUEUED",
        evaluationJobId: evaluationJob.id,
        evaluationJobStatus: evaluationJob.status,
      },
    });
  } catch (e) {
    return handleServiceError(e);
  }
}
