// Pure helpers cho xu ly text CV (Phase 3 Resume Parsing).
// Khong dep -> unit-test duoc, khong can DB.
// "Extract candidate name/email/phone where possible" - best-effort, khong bao
// gio ghi de du lieu HR da nhap (service se chi dien o phia client).

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/i;
// So dien thoai VN di dong: +84 | 0, sau do 3/5/7/8/9, roi 8 chu so (cho phep space/dash)
const PHONE_RE = /(?:\+?84|0)\s?(?:3|5|7|8|9)(?:[\s.-]?\d){8}/;
const DIGIT_RE = /\d/;
// Hien tuong pdfjs tach chu cai boi space: "C O N T A C T" -> khong phai ten
const SPACED_LETTERS_RE = /^(?:[A-ZÀ-Ỹ] )+[A-ZÀ-Ỹ]?$/;
// Token chua ky tu dac biet (khong phai ten nguoi)
const BAD_NAME_CHARS_RE = /[^\p{L}\p{M}.'-]/u;

export function isUnknownName(name: string): boolean {
  const n = name.trim().toLowerCase();
  return n === "" || n === "unknown candidate" || n === "unknown" || n === "n/a";
}

// Chuan hoa text parse: CRLF->LF, bo khoang trang thua cuoi dong, gop 3+ dong trong -> 1.
export function cleanParsedText(text: string, maxLength = 200_000): string {
  let t = String(text ?? "").replace(/\r\n?/g, "\n");
  t = t
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n");
  t = t.replace(/\n{3,}/g, "\n\n").trim();
  return t.slice(0, maxLength);
}

export interface ExtractedCandidateInfo {
  fullName?: string;
  email?: string;
  phone?: string;
}

function looksLikeName(line: string): boolean {
  const l = line.trim();
  if (l.length < 2 || l.length > 60) return false;
  if (DIGIT_RE.test(l)) return false;
  if (EMAIL_RE.test(l) || PHONE_RE.test(l)) return false;
  if (SPACED_LETTERS_RE.test(l)) return false;

  const tokens = l.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  // Loai dong nhieu token 1 ky tu (artifact "C O N T A C T S O F T...")
  const single = tokens.filter((t) => t.length === 1).length;
  if (tokens.length >= 3 && single / tokens.length >= 0.6) return false;
  // Moi token phai la chu cai (khong ky tu dac biet nhu : | # @)
  if (tokens.some((t) => BAD_NAME_CHARS_RE.test(t))) return false;
  return true;
}

export function extractCandidateInfo(text: string): ExtractedCandidateInfo {
  const out: ExtractedCandidateInfo = {};

  const email = text.match(EMAIL_RE);
  if (email) out.email = email[0].replace(/[.,;:]+$/, "");

  const phone = text.match(PHONE_RE);
  if (phone) {
    // Chuan hoa: bo separator; doi +84 -> 0
    const digits = phone[0].replace(/[^\d+]/g, "").replace(/^\+?84/, "0");
    out.phone = digits;
  }

  // Ten: dong dau tien (trong ~25 dong dau) co ve nhu ten nguoi
  const lines = cleanParsedText(text).split("\n").slice(0, 25);
  for (const raw of lines) {
    const line = raw.trim();
    if (looksLikeName(line)) {
      out.fullName = line.replace(/\s+/g, " ").replace(/[.:]+$/g, "").trim();
      break;
    }
  }

  return out;
}
