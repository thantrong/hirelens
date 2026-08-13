// Phase 3 Resume Parsing - application layer.
// Orchestrate: doc file tu storage -> parse -> luu parsedText + cap nhat status.
// Chi chay o system status (UPLOADED/PARSED). Loi -> mark FAILED, khong doi status.
//
// P1.3: Chi HIGH-confidence extraction duoc auto-persist; khong ghi de field HR
// da nhap / da confirmed. Email unique conflict -> warning, khong merge ngam.
// P2.1: Unexpected persistence failure -> best-effort mark FAILED (khong de PENDING).
import { prisma } from "@/lib/prisma";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import {
  parseResumeBuffer,
  PARSER_VERSION,
  ResumeParseError,
} from "@/infrastructure/parsing/resume-parser";
import {
  cleanParsedText,
  extractCandidateInfo,
  extractNameFromFileName,
  findNameInText,
  isUnknownName,
  toDeterministicFields,
  type CandidateExtraction,
  type ExtractedField,
} from "@/domain/resume-parsing";
import { buildLayoutArtifact } from "@/domain/resume-layout";
import { canTransition } from "@/domain/transitions";
import type { AuthContext } from "@/services/job.service";

const PARSE_ALLOWED_STATUSES = new Set(["UPLOADED", "PARSED"]);

export type ParseResult =
  | { ok: true; charCount: number; warnings: string[]; extracted: CandidateExtraction }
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

  // 2. Parse PDF/DOCX -> ParsedResumeDocument (layout-aware, P1.1)
  let parsedDoc: Awaited<ReturnType<typeof parseResumeBuffer>>;
  try {
    parsedDoc = await parseResumeBuffer(file.buffer, resumeFile.fileType);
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

  const text = cleanParsedText(parsedDoc.orderedText);
  if (text.length === 0) {
    const message =
      "CV không có lớp văn bản. Vui lòng tải lên PDF có text hoặc DOCX.";
    await markFailed(resumeFile.id, message);
    return { ok: false, error: "PARSE_EMPTY", message };
  }

  // 3. Extraction co confidence. Chi HIGH duoc persist; chi dien field con
  // thieu/placeholder, KHONG ghi de du lieu HR nhap / da confirmed.
  // Email la unique (dedup theo email) -> neu trich ra email da thuoc candidate
  // khac, bo qua + tra warning CANDIDATE_EMAIL_CONFLICT (khong claim, khong merge).
  const extracted = extractCandidateInfo(text, parsedDoc.blocks, parsedDoc.pageWidth);
  // Phase 3 output contract (PHASE_3_TO_4_DESIGN.md): layout artifact + warnings.
  // KHONG tu tach section (profile/skills/...) - do la trach nhiem cua Phase 4 (AI).
  const layout = buildLayoutArtifact(parsedDoc.blocks, text, parsedDoc.pageWidth);
  const warnings: string[] = [];
  for (const w of layout.warnings) {
    if (!warnings.includes(w)) warnings.push(w);
  }
  const candUpdate: {
    fullName?: string;
    email?: string;
    phone?: string;
    location?: string;
    linkedinUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
  } = {};

  // fullName: Uu tien TEN FILE (quy uoc: <ViTri>_<Ten_Khong_Dau>.<ext>).
  // Tu ten khong dau tim dang co dau trong CV (findNameInText). Neu file khong
  // dat ten theo quy uoc -> fallback ve heuristic noi dung (extracted.fullName).
  let fullNameExtraction: ExtractedField<string> | undefined;
  const fileNameExtraction = extractNameFromFileName(resumeFile.fileName);
  if (fileNameExtraction) {
    const accented = findNameInText(text, fileNameExtraction.value);
    fullNameExtraction = accented
      ? { value: accented.value, confidence: "HIGH" }
      : fileNameExtraction;
  } else {
    fullNameExtraction = extracted.fullName;
  }
  if (
    isUnknownName(app.candidate.fullName) &&
    fullNameExtraction?.confidence === "HIGH"
  ) {
    candUpdate.fullName = fullNameExtraction.value;
  }
  if (!app.candidate.email && extracted.email?.confidence === "HIGH") {
    const owner = await prisma.candidate.findUnique({
      where: { email: extracted.email.value },
      select: { id: true },
    });
    if (!owner || owner.id === app.candidate.id) {
      candUpdate.email = extracted.email.value;
    } else {
      warnings.push("CANDIDATE_EMAIL_CONFLICT");
    }
  }
  if (!app.candidate.phone && extracted.phone?.confidence === "HIGH") {
    candUpdate.phone = extracted.phone.value;
  }
  if (!app.candidate.location && extracted.location?.confidence === "HIGH") {
    candUpdate.location = extracted.location.value;
  }
  if (!app.candidate.linkedinUrl && extracted.linkedinUrl?.confidence === "HIGH") {
    candUpdate.linkedinUrl = extracted.linkedinUrl.value;
  }
  if (!app.candidate.githubUrl && extracted.githubUrl?.confidence === "HIGH") {
    candUpdate.githubUrl = extracted.githubUrl.value;
  }
  if (!app.candidate.portfolioUrl && extracted.portfolioUrl?.confidence === "HIGH") {
    candUpdate.portfolioUrl = extracted.portfolioUrl.value;
  }

  // HIGH-3: text layer ngheo nhung khong rong -> van parse thanh cong nhung
  // canh bao de xem xet OCR fallback (khong tu chay OCR o MVP).
  if (text.length < 40) {
    if (!warnings.includes("TEXT_LAYER_LOW_QUALITY")) warnings.push("TEXT_LAYER_LOW_QUALITY");
    if (!warnings.includes("OCR_RECOMMENDED")) warnings.push("OCR_RECOMMENDED");
  }

  // Phase 3 artifact (PHASE_3_TO_4_DESIGN.md Section 3): rawText + displayText +
  // blocks (id on dinh) + regionOrderCandidates + deterministicFields + warnings.
  const deterministicFields = toDeterministicFields(extracted, layout.blocks, {
    fullName: fullNameExtraction,
  });
  const artifact = {
    schemaVersion: "resume-parse-v1",
    parserVersion: PARSER_VERSION,
    rawText: parsedDoc.rawText,
    displayText: text,
    blocks: layout.blocks,
    regionOrderCandidates: layout.regionOrderCandidates,
    deterministicFields,
    warnings,
  };

  // 4. Transaction: luu parsedText + (co the) cap nhat Candidate + transition status.
  // P2.1: unexpected transaction failure -> mark FAILED (best-effort), khong de PENDING.
  try {
    await prisma.$transaction(async (tx) => {
      await tx.resumeFile.update({
        where: { id: resumeFile.id },
        data: {
          parsedText: text,
          parseWarnings: warnings,
          parseArtifact: JSON.parse(JSON.stringify(artifact)),
          parseStatus: "SUCCESS",
          parseError: null,
        },
      });
      // HIGH-4 (race): chi ghi field con TRONG tai thoi diem transaction chay,
      // khong ghi de du lieu HR co the da nhap luc parse dang chay.
      if (Object.keys(candUpdate).length > 0) {
        const cur = await tx.candidate.findUnique({
          where: { id: app.candidate.id },
        });
        const data: typeof candUpdate = {};
        if (candUpdate.fullName && cur && isUnknownName(cur.fullName)) data.fullName = candUpdate.fullName;
        if (candUpdate.email && cur && !cur.email) data.email = candUpdate.email;
        if (candUpdate.phone && cur && !cur.phone) data.phone = candUpdate.phone;
        if (candUpdate.location && cur && !cur.location) data.location = candUpdate.location;
        if (candUpdate.linkedinUrl && cur && !cur.linkedinUrl) data.linkedinUrl = candUpdate.linkedinUrl;
        if (candUpdate.githubUrl && cur && !cur.githubUrl) data.githubUrl = candUpdate.githubUrl;
        if (candUpdate.portfolioUrl && cur && !cur.portfolioUrl) data.portfolioUrl = candUpdate.portfolioUrl;
        if (Object.keys(data).length > 0) {
          await tx.candidate.update({
            where: { id: app.candidate.id },
            data,
          });
        }
      }
      // Chi transition UPLOADED -> PARSED. Re-parse tren PARSED giu nguyen status.
      if (app.status === "UPLOADED" && canTransition(app.status, "PARSED", "system")) {
        await tx.application.update({
          where: { id: applicationId },
          data: { status: "PARSED" },
        });
      }
    });
  } catch (e) {
    console.error(
      `[parse] resumeFile=${resumeFile.id} UNEXPECTED tx error:`,
      e instanceof Error ? e.message : e,
    );
    const message = "Không thể lưu kết quả phân tích. Vui lòng thử lại.";
    await markFailed(resumeFile.id, message).catch(() => {});
    return { ok: false, error: "PARSE_STORE_FAILED", message };
  }

  return {
    ok: true,
    charCount: text.length,
    warnings,
    extracted,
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
