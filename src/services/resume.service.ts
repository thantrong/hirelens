// P2.3: Resume hardening.
//  - Chi nhan cac type CV cho phep (whitelist).
//  - Kiem tra magic bytes (file signature) - khong tin MIME do client khai.
//  - Sanitize filename + Content-Disposition chuan RFC 5987 khi download.

export const ALLOWED_RESUME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export const MAX_RESUME_SIZE = 10 * 1024 * 1024; // 10MB

export interface ResumeFileInput {
  name: string;
  type: string;
  size: number;
  buffer: Buffer;
}

// Magic bytes cua cac dinh dang duoc phep.
function hasSignature(buffer: Buffer, type: string): boolean {
  const head = buffer.subarray(0, 8);
  if (type === "application/pdf") return head.subarray(0, 5).toString("latin1") === "%PDF-";
  // DOCX la ZIP container (PK\x03\x04)
  if (type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return head[0] === 0x50 && head[1] === 0x4b;
  }
  // DOC la OLE compound file (D0 CF 11 E0 A1 B1 1A E1)
  if (type === "application/msword") {
    return (
      head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0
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
  const ascii = sanitizeFilename(filename)
    .replace(/[^\x20-\x7e]/g, "_");
  const utf8 = encodeURIComponent(sanitizeFilename(filename));
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}
