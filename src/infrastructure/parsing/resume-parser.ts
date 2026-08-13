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
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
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
    }
  }
  return { blocks, orderedText: orderResumeDocument(blocks) };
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
    return { blocks: [], orderedText: text };
  }
  throw new ResumeParseError("Định dạng file không được hỗ trợ phân tích.");
}
