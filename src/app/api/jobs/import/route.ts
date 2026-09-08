import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthContext } from "@/lib/session";
import {
  importJdFromTextForUser,
  importJdFromFileForUser,
} from "@/services/jd-import.service";
import { handleServiceError } from "@/lib/api";

// POST /api/jobs/import - body: JSON {text} HOAC multipart {file}.
// Tra ve draft de dien san form; KHONG tao Job tai day (human-in-the-loop).
export async function POST(req: NextRequest) {
  const session = await auth();
  const user = getAuthContext(session);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "JD_FILE_REQUIRED" }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const draft = await importJdFromFileForUser(user, {
        buffer,
        mimeType: file.type || "application/octet-stream",
        fileName: file.name,
      });
      return NextResponse.json({ draft });
    }

    const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
    if (typeof body?.text !== "string") {
      return NextResponse.json({ error: "JD_TEXT_REQUIRED" }, { status: 400 });
    }
    const draft = await importJdFromTextForUser(user, body.text);
    return NextResponse.json({ draft });
  } catch (e) {
    return handleServiceError(e);
  }
}
