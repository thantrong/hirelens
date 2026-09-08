// Phase 7 - Nhap nhanh JD co san: van ban dan tu do hoac tep pdf/anh.
// Dong bo (sync): JD thuong nho, AI tra trong vai giay. KHONG ghi DB o day -
// draft chi dien san JobForm, luu tin van qua POST /api/jobs thong thuong.
import { getAiProvider, AiProviderError } from "@/infrastructure/ai";
import { parsePdfText } from "@/infrastructure/parsing/resume-parser";
import { ModelJdParseSchema, toJdDraft, type JdDraft } from "@/domain/jd-import";
import type { AuthContext } from "./job.service";

export const JD_TEXT_MIN = 30;
export const JD_TEXT_MAX = 60000;
const FILE_MAX_BYTES = 10 * 1024 * 1024; // 10MB, dung nguong voi resume
const NO_TEXT_MARKER = "[NO_TEXT]";

function detectFileKind(buf: Buffer): "pdf" | "image" | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image";
  return null;
}

async function parseWithProvider(
  text: string,
  extraWarnings: string[],
  source: "text" | "file",
): Promise<JdDraft> {
  const provider = await getAiProvider();
  const raw = await provider.parseJobDescription({ text });
  const parsed = ModelJdParseSchema.safeParse(raw);
  if (!parsed.success) throw new Error("JD_PARSE_FAILED");
  return toJdDraft(parsed.data, source, extraWarnings);
}

async function transcribeFile(
  file: { buffer: Buffer; fileName?: string },
  mimeType: string,
): Promise<string> {
  const provider = await getAiProvider();
  if (!provider.metadata().supportsVision) throw new Error("JD_FILE_NEEDS_VISION");
  try {
    return await provider.transcribeDocument({
      mimeType,
      dataBase64: file.buffer.toString("base64"),
      fileName: file.fileName,
    });
  } catch (e) {
    if (e instanceof AiProviderError && e.code === "AI_VISION_UNSUPPORTED") {
      throw new Error("JD_FILE_NEEDS_VISION");
    }
    throw new Error("JD_OCR_FAILED");
  }
}

// Dán văn bản JD -> draft. _user chi de RBAC thong nhat (moi user dang nhap
// deu duoc phep tao tin, khong co scope rieng can kiem o day).
export async function importJdFromTextForUser(
  _user: AuthContext,
  text: string,
): Promise<JdDraft> {
  const t = (text ?? "").trim();
  if (t.length < JD_TEXT_MIN) throw new Error("JD_TEXT_TOO_SHORT");
  if (t.length > JD_TEXT_MAX) throw new Error("JD_TEXT_TOO_LARGE");
  return parseWithProvider(t, [], "text");
}

// Tep pdf (uu tien text layer, scan thi OCR) hoac anh (png/jpg) -> draft.
export async function importJdFromFileForUser(
  _user: AuthContext,
  file: { buffer: Buffer; mimeType: string; fileName?: string },
): Promise<JdDraft> {
  if (file.buffer.length === 0) throw new Error("EMPTY_FILE");
  if (file.buffer.length > FILE_MAX_BYTES) throw new Error("FILE_TOO_LARGE");
  const kind = detectFileKind(file.buffer);
  if (!kind) throw new Error("UNSUPPORTED_FILE_TYPE");

  let text = "";
  const extraWarnings: string[] = [];
  if (kind === "pdf") {
    try {
      text = await parsePdfText(file.buffer);
    } catch {
      text = "";
    }
    if (text.trim().length < JD_TEXT_MIN) {
      extraWarnings.push(
        "Tệp PDF không có lớp văn bản (có thể là bản scan) — hệ thống đã dùng AI đọc hình ảnh.",
      );
      text = await transcribeFile(file, "application/pdf");
    }
  } else {
    // Magic bytes da xac dinh la PNG/JPG; mime tu client chi de tham khao.
    text = await transcribeFile(file, "image/png");
  }
  const clean = text.replace(NO_TEXT_MARKER, "").trim();
  if (clean.length < JD_TEXT_MIN) throw new Error("JD_FILE_UNREADABLE");
  return parseWithProvider(clean, extraWarnings, "file");
}
