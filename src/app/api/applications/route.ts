import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import {
  listApplicationsForUser,
  ListApplicationsQuerySchema,
  uploadApplication,
} from "@/services/application.service";
import { scheduleLocalDrain } from "@/infrastructure/queue/job-runner";
import { ALLOWED_RESUME_TYPES, MAX_RESUME_SIZE } from "@/services/resume.service";
import { handleServiceError } from "@/lib/api";

// GET /api/applications?jobId=&status=&recommendation=&operationalView=&search=&page=&pageSize=
export async function GET(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // P2.1: Zod validate query - invalid tra 400
    const sp = req.nextUrl.searchParams;
    const query = ListApplicationsQuerySchema.parse({
      jobId: sp.get("jobId") ?? undefined,
      status: sp.get("status") ?? undefined,
      recommendation: sp.get("recommendation") ?? undefined,
      operationalView: sp.get("operationalView") ?? undefined,
      search: sp.get("search") ?? undefined,
      page: sp.get("page") ?? undefined,
      pageSize: sp.get("pageSize") ?? undefined,
    });
    const result = await listApplicationsForUser(user, query);
    return NextResponse.json(result);
  } catch (e) {
    return handleServiceError(e);
  }
}

// POST /api/applications  (multipart/form-data)
// Upload flow: Candidate -> Application -> ResumeFile.
// fields: jobId, fullName, email?, phone?, location?, resume (File)
export async function POST(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const form = await req.formData();
    const jobId = String(form.get("jobId") ?? "");
    if (!jobId) return NextResponse.json({ error: "jobId bat buoc" }, { status: 400 });

    const resumeFile = form.get("resume");
    // P1.4: resume la BAT BUOC. Thieu file -> 400, khong tao DB record nao.
    if (!resumeFile || typeof resumeFile === "string" || resumeFile.size === 0) {
      return NextResponse.json({ error: "RESUME_REQUIRED" }, { status: 400 });
    }
    // P2.2: Reject truoc khi buffer toan bo file vao RAM. Size + MIME kiem
    // tra o day (metadata co san), magic bytes van duoc kiem tra trong service
    // sau khi da doc buffer co kich thuoc cho phep.
    if (resumeFile.size > MAX_RESUME_SIZE) {
      return NextResponse.json({ error: "FILE_TOO_LARGE" }, { status: 422 });
    }
    if (!ALLOWED_RESUME_TYPES.has(resumeFile.type)) {
      return NextResponse.json({ error: "UNSUPPORTED_FILE_TYPE" }, { status: 422 });
    }
    const buffer = Buffer.from(await resumeFile.arrayBuffer());
    const fileMeta = { name: resumeFile.name, type: resumeFile.type, size: resumeFile.size };

    // Tao Application + ResumeFile + durable PARSE_RESUME job (atomic trong 1
    // transaction). Phase 5.2: KHONG chay parse/AI inline - tra ve ngay trang
    // thai queued. Local drain chi la best-effort sau khi durable row ton tai;
    // neu process terminate -> du lieu van PENDING, recover duoc.
    const { application, parseJob } = await uploadApplication({
      jobId,
      user,
      source: "upload",
      candidate: {
        fullName: String(form.get("fullName") ?? "").trim() || "Unknown Candidate",
        email: String(form.get("email") ?? "").trim() || null,
        phone: String(form.get("phone") ?? "").trim() || null,
        location: String(form.get("location") ?? "").trim() || null,
        linkedinUrl: String(form.get("linkedinUrl") ?? "").trim() || null,
        githubUrl: String(form.get("githubUrl") ?? "").trim() || null,
        portfolioUrl: String(form.get("portfolioUrl") ?? "").trim() || null,
      },
      resume: { name: fileMeta.name, type: fileMeta.type, size: fileMeta.size, buffer },
    });

    // Best-effort local drain (demo/testing): khong await, durable row da ton tai.
    scheduleLocalDrain();

    return NextResponse.json(
      {
        application,
        pipeline: {
          parse: "QUEUED",
          parseJobId: parseJob.id,
          // Evaluation chi duoc enqueue sau khi parse thanh cong (handler).
          evaluation: "QUEUED_AFTER_PARSE",
        },
      },
      { status: 201 },
    );
  } catch (e) {
    return handleServiceError(e);
  }
}
