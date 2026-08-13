// PATCH /api/applications/[id]/candidate
// HR sua/xac nhan thong tin Candidate (P1.3). RBAC qua job.createdById.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import {
  UpdateCandidateInputSchema,
  updateCandidateForApplication,
} from "@/services/candidate.service";
import { handleServiceError } from "@/lib/api";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const body = await req.json();
    const input = UpdateCandidateInputSchema.parse(body);
    const candidate = await updateCandidateForApplication(id, user, input);
    return NextResponse.json({ candidate });
  } catch (e) {
    return handleServiceError(e);
  }
}
