// Phase 3: Parser PDF/DOCX -> text. Infrastructure layer (swap duoc lib).
// pdfjs-dist (PDF, legacy build cho Node/Turbopack) + mammoth (DOCX).
// MIME types nay khop ALLOWED_RESUME_TYPES trong src/services/resume.service.ts.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import mammoth from "mammoth";

export const MIME_PDF = "application/pdf";
export const MIME_DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Loi parser: message la tieng Viet than thien (duoc hien truc tiep o UI).
export class ResumeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResumeParseError";
  }
}

export async function parsePdfText(buffer: Buffer): Promise<string> {
  // Giu cau truc dong cua CV: item co `hasEOL` thi xuong dong, nguoc lai them
  // khoang cach. Khong noi toan bo trang thanh mot dong (guide Phase 3 §6).
  const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    for (const raw of content.items) {
      if (!("str" in raw)) continue;
      const item = raw as { str: string; hasEOL?: boolean };
      text += item.str;
      text += item.hasEOL ? "\n" : " ";
    }
    text += "\n";
  }
  return text;
}

export async function parseDocxText(buffer: Buffer): Promise<string> {
  const { value } = await mammoth.extractRawText({ buffer });
  return value;
}

// Dinh dang co the parse duoc (PDF/DOCX). .doc OLE cu khong ho tro MVP.
export function isSupportedParseType(fileType: string): boolean {
  return fileType === MIME_PDF || fileType === MIME_DOCX;
}

export async function parseResumeBuffer(
  buffer: Buffer,
  fileType: string,
): Promise<string> {
  if (fileType === MIME_PDF) return parsePdfText(buffer);
  if (fileType === MIME_DOCX) return parseDocxText(buffer);
  throw new ResumeParseError("Định dạng file không được hỗ trợ phân tích.");
}
