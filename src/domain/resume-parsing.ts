// Pure helpers cho xu ly text CV (Phase 3 Resume Parsing).
// Khong dep -> unit-test duoc, khong can DB.
import { findValueNearLabel, type ResumeTextBlock } from "@/domain/resume-layout";
//
// Contract confidence (P1.3 - .docs/PHASE_3_REVIEW_BY_CODEX.md):
//   Chi HIGH confidence duoc auto-persist vao Candidate.
//   MEDIUM/LOW chi duoc hien de HR xac nhan (khong persist).
// Field precedence o service: HR-entered > confirmed > HIGH parser > empty.

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/i;
// So dien thoai VN di dong: +84 | 0, sau do 3/5/7/8/9, roi 8 chu so (cho phep space/dash)
const PHONE_RE = /(?:\+?84|0)\s?(?:3|5|7|8|9)(?:[\s.-]?\d){8}/;
const DIGIT_RE = /\d/;
// Hien tuong pdfjs tach chu cai boi space: "C O N T A C T" -> khong phai ten
const SPACED_LETTERS_RE = /^(?:[A-ZÀ-Ỹ] )+[A-ZÀ-Ỹ]?$/;
// Token chua ky tu dac biet (khong phai ten nguoi)
const BAD_NAME_CHARS_RE = /[^\p{L}\p{M}.'-]/u;

// LinkedIn/GitHub: chi nhan URL http(s) hop le; normalize ve dang chuan.
const LINKEDIN_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([A-Za-z0-9_-]+)/i;
const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_-]+)/i;
const URL_RE = /(?:https?:\/\/)[^\s"'<>]+/gi;

export type FieldConfidence = "HIGH" | "MEDIUM" | "LOW";

export interface ExtractedField<T> {
  value: T;
  confidence: FieldConfidence;
}

export interface CandidateExtraction {
  fullName?: ExtractedField<string>;
  email?: ExtractedField<string>;
  phone?: ExtractedField<string>;
  location?: ExtractedField<string>;
  linkedinUrl?: ExtractedField<string>;
  githubUrl?: ExtractedField<string>;
  portfolioUrl?: ExtractedField<string>;
  warnings: string[];
}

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

// ============================================================
// Full-name extraction (P1.1 - chi nhan ten thuc su, khong nhan
// job title/skill/section header; cat suffix job title neu co).
// ============================================================

// Tu khoa phan section/header - dong chua chung khong phai ten nguoi.
const SECTION_HEADER_WORDS = new Set([
  "contact", "skills", "skill", "education", "experience", "projects", "project",
  "languages", "language", "summary", "profile", "objective", "employment",
  "work", "interests", "achievements", "certifications", "certification",
  "volunteer", "references", "hobbies", "activities", "awards", "overview",
  "about", "technical", "additional", "tools", "strengths", "honors",
  "publications", "courses", "training", "extracurricular", "affiliations",
  "memberships", "qualifications",
]);

// Tu khoa ky nang (mem + language) - loai "Effective Communication", "Teamwork"...
const SKILL_WORDS = new Set([
  "communication", "communicating", "teamwork", "leadership", "self-motivated",
  "selfmotivated", "motivated", "problem-solving", "problemsolving", "solving",
  "organizational", "organisation", "organizational", "management", "planning",
  "creativity", "creative", "critical", "thinking", "adaptability", "flexible",
  "flexibility", "initiative", "english", "japanese", "vietnamese", "chinese",
  "korean", "french", "german", "toeic", "jlpt",
]);

// Tu khoa job title / linh vuc - dung de cat suffix title khoi ten, hoac loai
// dong title thuan ("Backend Developer Intern", "Tester Intern"...).
const TITLE_WORDS = new Set([
  // role / level
  "intern", "internship", "developer", "engineer", "analyst", "tester",
  "manager", "lead", "senior", "junior", "fresher", "consultant", "specialist",
  "designer", "architect", "scientist", "researcher", "coordinator", "executive",
  "officer", "director", "head", "staff", "trainee", "apprentice", "freelance",
  "contractor", "writer", "editor", "marketer", "sales", "support", "assistant",
  "administrator", "accountant", "advisor", "auditor", "programmer", "mentor",
  // domain / stack
  "software", "backend", "frontend", "fullstack", "full-stack", "business",
  "quality", "assurance", "devops", "cloud", "web", "mobile", "ios", "android",
  "data", "science", "ai", "ml", "machine", "learning", "deep", "product",
  "project", "design", "ux", "ui", "marketing", "finance", "operations",
  "operation", "system", "systems", "network", "security", "database", "api",
  "test", "testing", "automation", "embedded", "firmware", "game", "crypto",
  "blockchain", "java", "python", "react", "node", "typescript", "sql",
  "excel", "git", "docker", "kubernetes", "tableau", "power", "bi", "it",
  "final", "year", "student", "graduate", "graduation",
  // project/section titles that must never be a name (body fallback guard)
  "hotel", "information", "retrieval", "weather", "classification", "credit",
  "university", "institute", "technologists", "mechatronics", "repository",
  "pipeline", "dashboard", "recommendation", "detection", "tracking",
]);

// Ten thanh pho VN + tu khoa location - khong coi la ten nguoi.
// Note: cac tu khoa viet khong dau (da duoc strip diacritics truoc khi so sanh)
// de bat ca "TP.Hồ Chí Minh", "Thành phố Hồ Chí Minh"... khi pdfjs tach ky tu.
const LOCATION_STOPWORDS = [
  "ho chi minh", "hcmc", "hcm", "ha noi", "hanoi", "da nang", "danang",
  "hai phong", "can tho", "hue", "bien hoa", "nha trang", "viet nam",
  "vietnam", "address", "location", "city", "district", "street", "tp",
  "tphcm", "thanh pho", "dia chi", "địa chỉ",
];

const NAME_HIGH_THRESHOLD = 50;

function evaluateNameLine(line: string): { name: string; score: number } | null {
  let l = line.trim().replace(/[.:,;]+$/g, "").trim();
  if (!l) return null;
  // "NAME - ROLE" / "NAME | ROLE" / "NAME – ROLE" -> giu phan ten
  const sep = l.split(/\s+[-–—|]\s+/);
  if (sep.length >= 2) l = sep[0].trim();
  if (!l) return null;

  const rawTokens = l.split(/\s+/).filter(Boolean);
  if (rawTokens.length < 2 || rawTokens.length > 6) return null;
  if (rawTokens.some((t) => DIGIT_RE.test(t))) return null;
  if (EMAIL_RE.test(l) || PHONE_RE.test(l)) return null;
  if (SPACED_LETTERS_RE.test(l)) return null;
  if (rawTokens.some((t) => BAD_NAME_CHARS_RE.test(t))) return null;
  // Token co dau cham ben trong ("TP.Hồ", "V.A") khong phai ten nguoi
  if (rawTokens.some((t) => /\p{L}\.\p{L}/u.test(t))) return null;

  const lower = rawTokens.map((t) => t.toLowerCase());
  const single = rawTokens.filter((t) => t.length === 1).length;
  if (rawTokens.length >= 3 && single / rawTokens.length >= 0.6) return null;

  // Location line ("Ho Chi Minh", "Ha Noi", "TP.Hồ Chí Minh") -> khong phai ten.
  // Strip diacritics + dau cham de bat bien the "TP.Hồ Chí Minh"/"Thành phố HCM".
  const joined = lower
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\./g, " ");
  if (LOCATION_STOPWORDS.some((w) => joined.includes(w))) return null;

  // Section header / skill -> khong phai ten
  if (lower.some((t) => SECTION_HEADER_WORDS.has(t))) return null;

  // Job title / domain word: cat suffix title neu co ten phia truoc
  const titleIdx = lower.findIndex((t) => TITLE_WORDS.has(t));
  let nameTokens = rawTokens;
  if (titleIdx >= 0) {
    if (titleIdx < 1) return null; // "Intern..." / "Backend..." khong co ten truoc
    nameTokens = rawTokens.slice(0, titleIdx);
    if (nameTokens.length < 2) return null;
  } else if (lower.some((t) => SKILL_WORDS.has(t))) {
    return null; // "Effective Communication"
  }

  const name = nameTokens.join(" ");
  const allCaps = name === name.toUpperCase();
  // title case: moi token bat dau bang chu hoa (gom dau tieng Viet)
  const titleCase = nameTokens.every((t) => /^[A-ZÀ-ỸĐ][\p{L}\p{M}.'-]*$/u.test(t));

  let score = 0;
  // All-caps la tin hieu manh cua ten (tren CV tieng Viet nhieu khi in HOA
  // de lam tieu de). Bonus 40 de ten 4 token cap duoc HIGH (review P1.1:
  // 'TRAN HAI PHI YEN AI Intern' -> ten 'TRAN HAI PHI YEN' HIGH).
  if (allCaps) score += 40;
  else if (titleCase) score += 45;
  else score -= 15; // lowercase -> nghi ngo

  if (nameTokens.length >= 2 && nameTokens.length <= 4) score += 10;
  if (nameTokens.length === 2 || nameTokens.length === 3) score += 5;

  return { name, score };
}

function extractFullName(text: string): ExtractedField<string> | undefined {
  const lines = cleanParsedText(text).split("\n").slice(0, 60);
  let best: { name: string; score: number } | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const candidate = evaluateNameLine(line);
    if (!candidate) continue;
    if (!best || candidate.score > best.score) best = candidate;
  }
  if (!best) return undefined;
  return {
    value: best.name,
    confidence: best.score >= NAME_HIGH_THRESHOLD ? "HIGH" : "LOW",
  };
}

// ============================================================
// Extraction tong hop (P1.3 - contract confidence).
// ============================================================
export function extractCandidateInfo(text: string, blocks?: ResumeTextBlock[], pageWidth?: number): CandidateExtraction {
  const out: CandidateExtraction = { warnings: [] };

  const fullName = extractFullName(text);
  if (fullName) out.fullName = fullName;

  const email = text.match(EMAIL_RE);
  if (email) {
    out.email = {
      value: email[0].replace(/[.,;:]+$/, "").toLowerCase(),
      confidence: "HIGH",
    };
  }

  const phone = text.match(PHONE_RE);
  if (phone) {
    const digits = phone[0].replace(/[^\d+]/g, "").replace(/^\+?84/, "0");
    out.phone = { value: digits, confidence: "HIGH" };
  }

  const linkedin = text.match(LINKEDIN_RE);
  if (linkedin) {
    out.linkedinUrl = {
      value: `https://www.linkedin.com/in/${linkedin[1]}`,
      confidence: "HIGH",
    };
  }

  const github = text.match(GITHUB_RE);
  if (github) {
    out.githubUrl = { value: `https://github.com/${github[1]}`, confidence: "HIGH" };
  }

  // Portfolio: URL http(s) dau tien khong phai linkedin/github. Best-effort
  // (MEDIUM -> khong auto-persist, chi hien de HR xac nhan).
  const urls = text.match(URL_RE) ?? [];
  for (const raw of urls) {
    const u = raw.replace(/[.,;:)]+$/g, "");
    if (!/^https?:\/\//i.test(u)) continue;
    if (/linkedin\.com|github\.com/i.test(u)) continue;
    out.portfolioUrl = { value: u, confidence: "MEDIUM" };
    break;
  }

  // Location (P2.1 - .docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md).
  // Uu tien SPATIAL (blocks co toa do): value gan label theo toa do -> HIGH neu
  // cung hang, MEDIUM neu value tren dong khac (khong auto-persist).
  // Text fallback: label+value cung dong -> HIGH (giu hanh vi cu); khong co
  // bang chung khong gian thi khong tra location.
  let locationSet = false;
  if (blocks && blocks.length > 0) {
    const spatial = findValueNearLabel(blocks, ["address", "location", "địa chỉ", "dia chi"], { pageWidth, field: "location" });
    if (spatial && spatial.value.length >= 3) {
      out.location = { value: spatial.value, confidence: spatial.confidence };
      locationSet = true;
    }
  }
  if (!locationSet) {
    for (const line of cleanParsedText(text).split("\n")) {
      if (!/(address|location|dia chi|địa chỉ)/i.test(line)) continue;
      const value = line
        .replace(/(address|location|dia chi|địa chỉ)\s*[:：-]*/gi, "")
        .replace(/[.:,;\s]+$/g, "")
        .trim();
      if (value.length >= 3) {
        out.location = { value, confidence: "HIGH" };
        locationSet = true;
        break;
      }
    }
  }

  return out;
}


// ============================================================
// Filename-based name extraction (P1.1 follow-up).
// Ly do: heuristic quet noi dung CV van nham cac tieu de project/section
// ("Hotel Information Retrieval", "TP.Hồ Chí Minh"...). Ten FILE do HR dat
// la tin hieu dang tin cay nhat.
//
// Quy uoc dat ten (thong nhat): `<Ten_Khong_Dau>_CV.<ext>` hoac
// `<ViTri>_<Ten_Khong_Dau>.<ext>`, vi du:
//   "Than_Vinh_Trong_CV.pdf"
//   "Frontend_Engineer_Than_Vinh_Trong.pdf"
//   "Data Analyst - Tran Hai Phi Yen.docx"
// Cac token chi vi tri / stopword se bi loc. Tu ten khong dau nay, tim dang
// co dau trong noi dung CV (findNameInText) de lay ten hien thi chuan.
// ============================================================

// Cac token trong ten file khong thuoc ten nguoi (vi tri, duoi CV, version,
// ten khoa hoc/section). Gop SECTION_HEADER_WORDS de loc "summary/profile/...".
const FILENAME_STOPWORDS = new Set([
  ...TITLE_WORDS,
  ...SECTION_HEADER_WORDS,
  "course", "class", "classes", "study", "studies", "training", "cert",
  "cv", "resume", "resumes", "hoso", "ho", "so", "hon", "ho so", "application",
  "app", "updated", "final", "new", "copy", "latest", "version", "ver",
  "2026", "2025", "2024", "2023", "2022",
]);

function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Tach camelCase ("NguyenTienDat" -> ["Nguyen","Tien","Dat"], "AIEngineer" ->
// ["AI","Engineer"]). Ho tro ten file that HR thuong dat kieu noi lien khong dau.
// KHONG tach giua cac chu cai viet hoa lien tiep cua acronym ("AI", "CV" giu
// nguyen) de stopword van loc duoc.
function splitCamelCase(token: string): string[] {
  const parts = token
    .split(
      /(?<=[a-zà-ỹđ0-9])(?=[A-ZÀ-ỸĐ])|(?<=[A-ZÀ-ỸĐ])(?=[A-ZÀ-ỸĐ][a-zà-ỹđ])/,
    )
    .filter(Boolean);
  return parts.length > 1 ? parts : [token];
}

// Trich ten tu ten file theo quy uoc. Tra ve ten khong dau, Title Case.
// Quy uoc chinh thuc: <HoTen>_<ViTri>.<ext> (vd
// "Than_Vinh_Trong_Frontend_Engineer.pdf", "NguyenTienDat_AIEngineer_cv.pdf").
export function extractNameFromFileName(
  fileName: string,
): { value: string; confidence: "HIGH" } | undefined {
  const base = fileName.replace(/\.[^.]*$/, ""); // bo phan mo rong
  const rawTokens = base.split(/[_\-.\s]+/).filter(Boolean);
  const nameTokens: string[] = [];
  for (const raw of rawTokens) {
    const wholeLower = raw.toLowerCase();
    // CHECK CA TOKEN GOC truoc: "CV" -> "cv" la stopword (khong cho split thanh
    // "C","V"); "AI" -> stopword; "2026" -> digit. Neu bo qua se ro ri token le.
    if (FILENAME_STOPWORDS.has(wholeLower)) continue;
    if (/\d/.test(raw)) continue;
    if (LOCATION_STOPWORDS.includes(stripDiacritics(wholeLower))) continue;
    // Ten noi lien camelCase: "NguyenTienDat" -> Nguyen Tien Dat.
    const parts = splitCamelCase(raw);
    for (const t of parts) {
      const lower = t.toLowerCase();
      if (FILENAME_STOPWORDS.has(lower)) continue;
      if (/\d/.test(t)) continue;
      if (LOCATION_STOPWORDS.includes(stripDiacritics(lower))) continue;
      if (!/^[\p{L}\p{M}.'-]+$/u.test(t)) continue; // chi chu cai (co dau)
      // GIU token 1 ky tu (ten Viet thuong co "A"/"B"/"C": "Nguyen Van A").
      // An toan: `nameTokens.length < 2` duoi day loai truong hop chi con 1 token
      // (vd "cv.pdf" -> [] , "A.pdf" -> 1 token -> undefined).
      nameTokens.push(t);
    }
  }
  if (nameTokens.length < 2 || nameTokens.length > 5) return undefined;
  const value = nameTokens
    .map((t) => t[0].toUpperCase() + t.slice(1).toLowerCase())
    .join(" ");
  return { value, confidence: "HIGH" };
}

// Khong phan tach bieu do
function nameWordLengths(name: string): number[] {
  return stripDiacritics(name.toLowerCase()).split(/\s+/).filter(Boolean).map((w) => w.length);
}

// Tim dong trong CV co ten trung (khong dau, khong phan biet hoa thuong) voi
// ten khong dau tu filename. Tra ve dang co dau trong CV neu co, nguoc lai undefined.
// Pass 1: khop token chinh xac ("Nguyen Van A" o CV).
// Pass 2: khop artifact pdfjs tach chu ("THÂN V Ĩ NH TR Ọ NG") - gop lai
// theo do dai tu cua ten de khoi phuc dang co dau ("THÂN VĨNH TRỌNG").
export function findNameInText(
  text: string,
  name: string,
): { value: string } | undefined {
  const target = stripDiacritics(name.toLowerCase()).split(/\s+/).filter(Boolean);

  // Pass 1 - exact token match
  for (const raw of cleanParsedText(text).split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const lineTokens = stripDiacritics(line.replace(/[.:,;]+$/g, "").toLowerCase())
      .split(/\s+/)
      .filter(Boolean);
    if (lineTokens.length !== target.length) continue;
    if (lineTokens.join(" ") === target.join(" ")) {
      return { value: line };
    }
  }

  // Pass 2 - pdfjs spaced-letter artifact: "THÂN V Ĩ NH TR Ọ NG"
  const nfc = name.normalize("NFC");
  const collapsedTarget = stripDiacritics(nfc.toLowerCase()).replace(/\s+/g, "");
  if (collapsedTarget.length === 0) return undefined;
  const wordLens = nameWordLengths(nfc);
  for (const raw of cleanParsedText(text).split("\n")) {
    const line = raw.normalize("NFC").trim();
    if (!line) continue;
    const collapsedLine = line.replace(/\s+/g, "");
    if (stripDiacritics(collapsedLine.toLowerCase()) !== collapsedTarget) continue;
    // Chia lai ky tu (NFC, co dau) theo do dai tu cua ten -> khoi phuc ten co dau
    const chars = Array.from(collapsedLine);
    const out: string[] = [];
    let i = 0;
    for (const len of wordLens) {
      out.push(chars.slice(i, i + len).join(""));
      i += len;
    }
    return { value: out.join(" ") };
  }

  return undefined;
}

// ============================================================
// Deterministic fields contract (PHASE_3_TO_4_DESIGN.md Section 3).
// Phase 3 chi tra ve cac field co the kiem chung duoc, kem confidence +
// sourceBlockIds de Phase 4 (AI) truy vet evidence. Khong co section-splitting.
// ============================================================

export type DeterministicFieldName =
  | "fullName"
  | "email"
  | "phone"
  | "location"
  | "linkedinUrl"
  | "githubUrl"
  | "portfolioUrl";

export interface DeterministicField {
  field: DeterministicFieldName;
  value: string;
  confidence: FieldConfidence;
  sourceBlockIds: string[];
}

// Best-effort: tim cac block chua value (evidence cho Phase 4). Tra ve id block
// (da gan o layout artifact) cua nhung block co text nam trong value.
export function blockIdsForValue(
  value: string,
  blocks: ResumeTextBlock[],
  limit = 6,
): string[] {
  const norm = (s: string) =>
    stripDiacritics(s).toLowerCase().replace(/[\s.·:;,()\[\]'"“”\-–—]+/g, "");
  const v = norm(value.trim());
  if (!v || v.length < 3) return [];
  const out: string[] = [];
  for (const b of blocks) {
    const t = norm(b.text.trim());
    if (!t || t.length < 3) continue;
    // block text la thanh phan cua value, hoac value la thanh phan cua block
    // text (email/phone/url thuong nam trong block "Email: x@y.com").
    if ((v.includes(t) || t.includes(v)) && !out.includes(b.id ?? "")) {
      out.push(b.id ?? "");
    }
    if (out.length >= limit) break;
  }
  return out;
}

// Chuyen CandidateExtraction -> DeterministicField[] (kem sourceBlockIds).
// `fullName` co the duoc override boi filename policy (service).
export function toDeterministicFields(
  extracted: CandidateExtraction,
  blocks: ResumeTextBlock[],
  opts?: { fullName?: ExtractedField<string> },
): DeterministicField[] {
  const out: DeterministicField[] = [];
  const push = (field: DeterministicFieldName, ef?: ExtractedField<string>) => {
    if (!ef || !ef.value) return;
    out.push({
      field,
      value: String(ef.value),
      confidence: ef.confidence,
      sourceBlockIds: blockIdsForValue(String(ef.value), blocks),
    });
  };
  push("fullName", opts?.fullName ?? extracted.fullName);
  push("email", extracted.email);
  push("phone", extracted.phone);
  push("location", extracted.location);
  push("linkedinUrl", extracted.linkedinUrl);
  push("githubUrl", extracted.githubUrl);
  push("portfolioUrl", extracted.portfolioUrl);
  return out;
}
