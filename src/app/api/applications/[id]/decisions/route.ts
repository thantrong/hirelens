import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { createDecision } from "@/services/decision.service";
import { handleServiceError } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/applications/:id/decisions  body: { decision, reason?, aiEvaluationId?, aiWasHelpful?, aiAccuracyRating? }
export async function POST(req: NextRequest, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const body = await req.json();
    const decision = await createDecision(id, user, body);
    return NextResponse.json({ decision }, { status: 201 });
  } catch (e) {
    return handleServiceError(e);
  }
}
