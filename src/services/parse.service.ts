// Phase 3 Resume Parsing - application layer.
// Orchestrate: doc file tu storage -> parse -> luu parsedText + cap nhat status.
// Chi chay o system status (UPLOADED/PARSED). Loi -> mark FAILED, khong doi status.
import { prisma } from "@/lib/prisma";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import {
  parseResumeBuffer,
  ResumeParseError,
} from "@/infrastructure/parsing/resume-parser";
import {
  cleanParsedText,
  extractCandidateInfo,
  isUnknownName,
} from "@/domain/resume-parsing";
import { canTransition } from "@/domain/transitions";
import type { AuthContext } from "@/services/job.service";

const PARSE_ALLOWED_STATUSES = new Set(["UPLOADED", "PARSED"]);

export type ParseResult =
  | { ok: true; fullName?: string; email?: string; phone?: string; charCount: number }
  | { ok: false; error: string; message: string };

async function markFailed(
  resumeFileId: string,
  message: string,
): Promise<void> {
  await prisma.resumeFile.update({
    where: { id: resumeFileId },
    data: { parseStatus: "FAILED", parseError: message },
  });
}

async function doParse(applicationId: string): Promise<ParseResult> {
  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    include: { resumeFile: true, candidate: true },
  });
  if (!app) throw new Error("APP_NOT_FOUND");
  if (!app.resumeFile) throw new Error("RESUME_NOT_FOUND");
  if (!PARSE_ALLOWED_STATUSES.has(app.status)) {
    throw new Error("PARSE_NOT_ALLOWED");
  }
  const resumeFile = app.resumeFile;

  // 1. Doc file tu private storage
  let file: { buffer: Buffer; mimeType: string };
  try {
    file = await fileStorage.read(resumeFile.storageKey);
  } catch {
    await markFailed(
      resumeFile.id,
      "Không tìm thấy file CV trên hệ thống. Vui lòng tải lại CV.",
    );
    return { ok: false, error: "RESUME_FILE_MISSING", message: "Không tìm thấy file CV trên hệ thống." };
  }

  // 2. Parse PDF/DOCX -> text
  let rawText: string;
  try {
    rawText = await parseResumeBuffer(file.buffer, resumeFile.fileType);
  } catch (e) {
    // Chi message nghiep vu (ResumeParseError) duoc hien len UI.
    // Loi internal (pdfjs/mammoth/Prisma/fs) -> message generic + log chi tiet
    // o server. Khong log buffer, parsed text, email, phone hoac noi dung CV.
    const isBusiness = e instanceof ResumeParseError;
    const message = isBusiness
      ? e.message
      : "Không thể phân tích CV. Vui lòng kiểm tra lại file.";
    if (!isBusiness) {
      console.error(
        `[parse] resumeFile=${resumeFile.id} UNEXPECTED parse error:`,
        e instanceof Error ? e.message : e,
      );
    }
    await markFailed(resumeFile.id, message);
    return { ok: false, error: "PARSE_FAILED", message };
  }

  const text = cleanParsedText(rawText);
  if (text.length === 0) {
    const message =
      "CV không có lớp văn bản. Vui lòng tải lên PDF có text hoặc DOCX.";
    await markFailed(resumeFile.id, message);
    return { ok: false, error: "PARSE_EMPTY", message };
  }

  // 3. Best-effort: chi dien field con thieu/placeholder, KHONG ghi de du lieu HR nhap.
  // Email la unique (dedup theo email) -> neu gia tri trich xuat da thuoc candidate khac,
  // bo qua (khong claim cho candidate nay, khong fail parse).
  const info = extractCandidateInfo(text);
  const candUpdate: { fullName?: string; email?: string; phone?: string } = {};
  if (isUnknownName(app.candidate.fullName) && info.fullName) {
    candUpdate.fullName = info.fullName;
  }
  if (!app.candidate.email && info.email) {
    const owner = await prisma.candidate.findUnique({
      where: { email: info.email },
      select: { id: true },
    });
    if (!owner || owner.id === app.candidate.id) {
      candUpdate.email = info.email;
    }
  }
  if (!app.candidate.phone && info.phone) candUpdate.phone = info.phone;

  // 4. Transaction: luu parsedText + (co the) cap nhat Candidate + transition status
  await prisma.$transaction(async (tx) => {
    await tx.resumeFile.update({
      where: { id: resumeFile.id },
      data: { parsedText: text, parseStatus: "SUCCESS", parseError: null },
    });
    if (Object.keys(candUpdate).length > 0) {
      await tx.candidate.update({
        where: { id: app.candidate.id },
        data: candUpdate,
      });
    }
    // Chi transition UPLOADED -> PARSED. Re-parse tren PARSED giu nguyen status.
    if (app.status === "UPLOADED" && canTransition(app.status, "PARSED", "system")) {
      await tx.application.update({
        where: { id: applicationId },
        data: { status: "PARSED" },
      });
    }
  });

  return {
    ok: true,
    fullName: info.fullName,
    email: info.email,
    phone: info.phone,
    charCount: text.length,
  };
}

// Internal path - goi tu queue/worker (ADR-008 inline MVP), khong scope theo user.
export async function parseResumeInternal(applicationId: string): Promise<ParseResult> {
  return doParse(applicationId);
}

// Public path - goi tu API route, co scope check (RBAC single-tenant).
export async function parseResume(
  applicationId: string,
  user: AuthContext,
): Promise<ParseResult> {
  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { job: { select: { createdById: true } } },
  });
  if (!app) throw new Error("APP_NOT_FOUND");
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) {
    throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  }
  return doParse(applicationId);
}
