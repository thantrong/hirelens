import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import { getApplicationForUser } from "@/services/application.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { getPdfInfo } from "@/infrastructure/parsing/resume-parser";
import {
  buildContentDisposition,
  buildInlineDisposition,
  isImageResumeType,
} from "@/services/resume.service";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/applications/:id/resume -> download CV (PII: authenticated + authorized).
// ?inline=1 -> Content-Disposition: inline (de iframe/embed xem truoc PDF).
// ?info=1  -> JSON { pageCount, pageWidth, pageHeight } (do cao iframe xem truoc).
// Mac dinh (khong co query) -> attachment (download).
export async function GET(req: Request, { params }: Ctx) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const search = new URL(req.url).searchParams;
  const inline = search.get("inline") === "1";
  const info = search.get("info") === "1";
  const app = await getApplicationForUser(id, user);
  if (!app) return NextResponse.json({ error: "APP_NOT_FOUND" }, { status: 404 });
  if (!app.resumeFile) return NextResponse.json({ error: "NO_RESUME" }, { status: 404 });

  try {
    const { buffer, mimeType } = await fileStorage.read(app.resumeFile.storageKey);

    if (info) {
      // Phase 5.6: anh khong co trang PDF - tra kich thuoc gan A4 de iframe
      // preview on dinh (trinh duyet tu hien anh voi Content-Type dung).
      if (isImageResumeType(app.resumeFile.fileType)) {
        return NextResponse.json({ pageCount: 1, pageWidth: 794, pageHeight: 1123 });
      }
      const pdfInfo = await getPdfInfo(buffer);
      return NextResponse.json(pdfInfo);
    }

    // P2.3: dung Content-Disposition chuan RFC 5987 (attachment mac dinh, inline khi preview)
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": inline
          ? buildInlineDisposition(app.resumeFile.fileName)
          : buildContentDisposition(app.resumeFile.fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "RESUME_READ_ERROR" }, { status: 500 });
  }
}
