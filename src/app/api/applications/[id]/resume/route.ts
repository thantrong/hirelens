import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { getApplicationForUser } from "@/services/application.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { buildContentDisposition } from "@/services/resume.service";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/applications/:id/resume -> download CV (PII: authenticated + authorized)
export async function GET(_req: Request, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const app = await getApplicationForUser(id, user);
  if (!app) return NextResponse.json({ error: "APP_NOT_FOUND" }, { status: 404 });
  if (!app.resumeFile) return NextResponse.json({ error: "NO_RESUME" }, { status: 404 });

  try {
    const { buffer, mimeType } = await fileStorage.read(app.resumeFile.storageKey);
    // P2.3: dung Content-Disposition chuan RFC 5987 (attachment, khong inline raw)
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": buildContentDisposition(app.resumeFile.fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "RESUME_READ_ERROR" }, { status: 500 });
  }
}
