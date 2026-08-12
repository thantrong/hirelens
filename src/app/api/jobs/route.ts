import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { listJobs, createJob, ListJobsQuerySchema } from "@/services/job.service";
import { handleServiceError } from "@/lib/api";

// GET /api/jobs?status=&search=
export async function GET(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // P2.1: Zod validate query - invalid tra 400
    const sp = req.nextUrl.searchParams;
    const query = ListJobsQuerySchema.parse({
      status: sp.get("status") ?? undefined,
      search: sp.get("search") ?? undefined,
    });
    const jobs = await listJobs(user, query);
    return NextResponse.json({ jobs });
  } catch (e) {
    return handleServiceError(e);
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const job = await createJob(body, user.id);
    return NextResponse.json({ job }, { status: 201 });
  } catch (e) {
    return handleServiceError(e);
  }
}
