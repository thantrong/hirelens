// P2.3: Resume hardening.
//  - Chi nhan cac type CV cho phep (whitelist).
//  - Kiem tra magic bytes (file signature) - khong tin MIME do client khai.
//  - Sanitize filename + Content-Disposition chuan RFC 5987 khi download.

export const ALLOWED_RESUME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  // Phase 5.6: CV anh (chup/man hinh) - parse bang AI vision (transcribeDocument)
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const IMAGE_RESUME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function isImageResumeType(fileType: string): boolean {
  return IMAGE_RESUME_TYPES.has(fileType);
}

export const MAX_RESUME_SIZE = 10 * 1024 * 1024; // 10MB

export interface ResumeFileInput {
  name: string;
  type: string;
  size: number;
  buffer: Buffer;
}

// Magic bytes cua cac dinh dang duoc phep.
function hasSignature(buffer: Buffer, type: string): boolean {
  const head = buffer.subarray(0, 12);
  if (type === "application/pdf") return head.subarray(0, 5).toString("latin1") === "%PDF-";
  // DOCX la ZIP container (PK\x03\x04)
  if (type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return head[0] === 0x50 && head[1] === 0x4b;
  }
  // JPEG: FF D8 FF
  if (type === "image/jpeg") {
    return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (type === "image/png") {
    return (
      head[0] === 0x89 &&
      head[1] === 0x50 &&
      head[2] === 0x4e &&
      head[3] === 0x47 &&
      head[4] === 0x0d &&
      head[5] === 0x0a &&
      head[6] === 0x1a &&
      head[7] === 0x0a
    );
  }
  // WebP: RIFF....WEBP
  if (type === "image/webp") {
    return (
      head.subarray(0, 4).toString("latin1") === "RIFF" &&
      head.subarray(8, 12).toString("latin1") === "WEBP"
    );
  }
  return false;
}

// Validate day du: type + size + magic bytes. Throw domain error neu khong hop le.
export function validateResumeFile(file: ResumeFileInput): void {
  if (!ALLOWED_RESUME_TYPES.has(file.type)) throw new Error("UNSUPPORTED_FILE_TYPE");
  if (file.size > MAX_RESUME_SIZE) throw new Error("FILE_TOO_LARGE");
  if (file.buffer.length === 0) throw new Error("EMPTY_FILE");
  if (!hasSignature(file.buffer, file.type)) throw new Error("FILE_TYPE_MISMATCH");
}

// Bo path separator + ky tu nguy hiem khoi filename (chi giu ten file sach).
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "resume";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f"<>]/g, "")
    .replace(/\s+/g, "_")
    .trim();
  return cleaned || "resume";
}

// Content-Disposition chuan RFC 5987: filename* cho UTF-8, filename fallback ASCII.
export function buildContentDisposition(filename: string): string {
  return buildDisposition(filename, "attachment");
}

// Preview (xem truoc CV): dung "inline" de trinh duyet hien thi trong iframe/embed,
// thay vi bat download. Chi ap dung cho PDF (trinh duyet co PDF viewer tich hop).
export function buildInlineDisposition(filename: string): string {
  return buildDisposition(filename, "inline");
}

function buildDisposition(filename: string, mode: "attachment" | "inline"): string {
  const ascii = sanitizeFilename(filename)
    .replace(/[^\x20-\x7e]/g, "_");
  const utf8 = encodeURIComponent(sanitizeFilename(filename));
  return `${mode}; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}
