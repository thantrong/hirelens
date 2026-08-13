// Phase 3: Parser PDF/DOCX -> ParsedResumeDocument (layout-aware, P1.1).
// Infrastructure layer (swap duoc lib). pdfjs-dist (PDF, legacy build cho
// Node/Turbopack) + mammoth (DOCX).
//
// P1.1 (layout): giu blocks co toa do (x,y,width,height,fontSize,page) va order
// lai thanh orderedText theo thu tu doc dung (header truoc, cot trai -> phai).
// MIME types nay khop ALLOWED_RESUME_TYPES trong src/services/resume.service.ts.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import mammoth from "mammoth";
import {
  orderResumeDocument,
  type ParsedResumeDocument,
  type ResumeTextBlock,
} from "@/domain/resume-layout";

// Version cua parse artifact (PHASE_3_TO_4_DESIGN.md Section 3).
export const PARSER_VERSION = "resume-parse-layout-v2";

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

// Thu thap blocks co toa do tu PDF (text layer). Khong OCR - chi doc text
// nhung san. `hasEOL` giu de tai dung dong khi can.
export async function parsePdfDocument(buffer: Buffer): Promise<ParsedResumeDocument> {
  const doc = await getDocument({ data: new Uint8Array(buffer) }).promise;
  const blocks: ResumeTextBlock[] = [];
  const rawChunks: string[] = []; // rawText: thu tu trich xuat (chua reorder)
  let pageWidth = 595; // fallback A4
  let pageHeight = 842;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    pageWidth = viewport.width;
    pageHeight = viewport.height;
    const content = await page.getTextContent();
    let pageRaw = "";
    for (const raw of content.items) {
      if (!("str" in raw)) continue;
      const it = raw as {
        str: string;
        transform?: number[];
        width?: number;
        height?: number;
        hasEOL?: boolean;
      };
      if (!it.str) continue;
      const [, , , d, e, f] = it.transform ?? [1, 0, 0, 1, 0, 0];
      const height = it.height ?? 0;
      blocks.push({
        page: i,
        text: it.str,
        x: e,
        y: f,
        width: it.width ?? 0,
        height,
        fontSize: Math.abs(d) || height,
        hasEOL: !!it.hasEOL,
      });
      pageRaw += it.str;
      if (it.hasEOL) pageRaw += "\n";
    }
    rawChunks.push(pageRaw);
  }
  return {
    blocks,
    rawText: rawChunks.join("\n"),
    orderedText: orderResumeDocument(blocks, pageWidth),
    pageWidth,
    pageHeight,
  };
}

// Compatibility string API - van giu cho code/review muon doc text phang.
export async function parsePdfText(buffer: Buffer): Promise<string> {
  return (await parsePdfDocument(buffer)).orderedText;
}

export async function parseDocxText(buffer: Buffer): Promise<string> {
  const { value } = await mammoth.extractRawText({ buffer });
  return value;
}

// Dinh dang co the parse duoc (PDF/DOCX). .doc OLE cu khong ho tro MVP.
export function isSupportedParseType(fileType: string): boolean {
  return fileType === MIME_PDF || fileType === MIME_DOCX;
}

// Tra ve ParsedResumeDocument: PDF -> blocks + orderedText (layout-aware);
// DOCX -> khong co layout (mammoth), blocks rong, orderedText = text.
export async function parseResumeBuffer(
  buffer: Buffer,
  fileType: string,
): Promise<ParsedResumeDocument> {
  if (fileType === MIME_PDF) return parsePdfDocument(buffer);
  if (fileType === MIME_DOCX) {
    const text = await parseDocxText(buffer);
    return { blocks: [], rawText: text, orderedText: text, pageWidth: 0, pageHeight: 0 };
  }
  throw new ResumeParseError("Định dạng file không được hỗ trợ phân tích.");
}

// Thong tin nhan de do cao iframe xem truoc: so trang + kich thuoc trang dau.
// Chi getDocument + getPage(1) (nhe) - khong render toan bo.
export async function getPdfInfo(buffer: Buffer): Promise<{
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
}> {
  const task = getDocument({ data: new Uint8Array(buffer) });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    return { pageCount: doc.numPages, pageWidth: vp.width, pageHeight: vp.height };
  } finally {
    await task.destroy();
  }
}
