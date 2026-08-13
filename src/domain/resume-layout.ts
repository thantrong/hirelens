// ============================================================================
// Layout-aware resume model + ordering (P1.1 / P1.3 - .docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md).
// Pure module (khong I/O): thu thap toa do/font metadata, nhom dong, phat hien
// header + cot, order lai theo thu tu doc dung (header truoc, cot trai -> cot
// phai), va xay dung StructuredResume cho Phase 4.
// ============================================================================

// Mot "khoi" text trong PDF: text + vi tri (x,y,width,height) + font size.
// pdfjs tra `transform` matrix [a,b,c,d,e,f] voi e = translateX, f = translateY
// (y goc duoi-trai). `hasEOL` cho biet item co xuat dong moi sau no khong.
export interface ResumeTextBlock {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  hasEOL: boolean;
}

// San pham cua parser: giu blocks (co toa do) + orderedText (da order lai).
// Extraction va Phase 4 phai dung layout document, khong phai flat string.
export interface ParsedResumeDocument {
  blocks: ResumeTextBlock[];
  orderedText: string;
}

// Du lieu co cau truc cho Phase 4 (P1.3) - khong gui flat string lam contract.
export interface ResumeSectionItem {
  title: string;
  detail: string;
  lines: string[];
}

export interface ResumeSection {
  title: string;
  items: ResumeSectionItem[];
  lines: string[];
}

export interface StructuredResume {
  header?: { name?: string; title?: string };
  contact?: { email?: string; phone?: string; location?: string; links: string[] };
  profile?: string;
  skills: string[];
  education: ResumeSectionItem[];
  experience: ResumeSectionItem[];
  projects: ResumeSectionItem[];
  otherSections: ResumeSection[];
  warnings: string[];
}

// Warning khi thu tu doc khong chac chan (vi du CV hai cot).
export const LAYOUT_ORDER_UNCERTAIN = "LAYOUT_ORDER_UNCERTAIN";

// Tolerances (px, don vi pdfjs)
export const Y_TOLERANCE = 6; // cac block cung hang nam trong khoang y nay
const COLUMN_GUTTER_MIN = 40; // khoang trong giua hai cot toi thieu de coi la 2 cot

export function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Nhom blocks thanh cac dong (cung y trong tolerance), moi dong sort theo x,
// cac dong sort theo y giam dan (tren xuong).
export function groupBlocksIntoLines(blocks: ResumeTextBlock[]): ResumeTextBlock[][] {
  const sorted = [...blocks].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: ResumeTextBlock[][] = [];
  for (const b of sorted) {
    const line = lines.find((l) => Math.abs(l[0].y - b.y) <= Y_TOLERANCE);
    if (line) line.push(b);
    else lines.push([b]);
  }
  for (const l of lines) l.sort((a, b) => a.x - b.x);
  lines.sort((a, b) => b[0].y - a[0].y);
  return lines;
}

export function lineText(line: ResumeTextBlock[]): string {
  return line
    .map((b) => b.text)
    .join(" ")
    .trim();
}

function groupByPage(blocks: ResumeTextBlock[]): ResumeTextBlock[][] {
  const map = new Map<number, ResumeTextBlock[]>();
  for (const b of blocks) {
    const arr = map.get(b.page) ?? [];
    arr.push(b);
    map.set(b.page, arr);
  }
  return [...map.values()];
}

// Phat hien hai cot: block phan lon `x` nam trai midline, block nam phai, va
// co khoang trong (gutter) giua hai cum. Block vat qua midline = full-width
// (header / section header ngang). Tra ve { isTwoColumn, fullWidth, left, right }.
export function partitionColumns(blocks: ResumeTextBlock[]): {
  isTwoColumn: boolean;
  fullWidth: ResumeTextBlock[];
  left: ResumeTextBlock[];
  right: ResumeTextBlock[];
} {
  const pageWidth = blocks.reduce((m, b) => Math.max(m, b.x + b.width), 0) || 1;
  const mid = pageWidth / 2;
  const fullWidth: ResumeTextBlock[] = [];
  const left: ResumeTextBlock[] = [];
  const right: ResumeTextBlock[] = [];
  for (const b of blocks) {
    if (b.x < mid && b.x + b.width > mid) fullWidth.push(b);
    else if (b.x + b.width <= mid) left.push(b);
    else right.push(b);
  }
  const leftMax = left.length ? Math.max(...left.map((b) => b.x + b.width)) : 0;
  const rightMin = right.length ? Math.min(...right.map((b) => b.x)) : 0;
  const hasGutter = left.length > 0 && right.length > 0 && rightMin - leftMax > COLUMN_GUTTER_MIN;
  return { isTwoColumn: hasGutter, fullWidth, left, right };
}

// Order lai document theo thu tu doc dung:
//   - Single column: cac dong tren xuong.
//   - Hai cot: header/full-width truoc (tren xuong), roi cot trai, roi cot phai.
// Khong mat text nao (moi block thuoc dung 1 nhom).
export function orderResumeDocument(blocks: ResumeTextBlock[]): string {
  const out: string[] = [];
  for (const pageBlocks of groupByPage(blocks)) {
    const { isTwoColumn, fullWidth, left, right } = partitionColumns(pageBlocks);
    if (!isTwoColumn) {
      for (const l of groupBlocksIntoLines(pageBlocks)) out.push(lineText(l));
      continue;
    }
    for (const l of groupBlocksIntoLines(fullWidth)) out.push(lineText(l));
    for (const l of groupBlocksIntoLines(left)) out.push(lineText(l));
    for (const l of groupBlocksIntoLines(right)) out.push(lineText(l));
  }
  return out.filter(Boolean).join("\n");
}

// ============================================================================
// StructuredResume (P1.3) - best-effort section detection tren orderedText.
// ============================================================================
const SECTION_KEYWORDS = [
  "contact", "skills", "skill", "education", "experience", "projects", "project",
  "languages", "language", "summary", "profile", "objective", "about",
  "certifications", "certification", "achievements", "awards", "interests",
  "hobbies", "volunteer", "references", "publications", "training", "tools",
  // tieng Viet (strip dau): "KỸ NĂNG" -> "ky nang"
  "ky nang", "kinh nghiem", "hoc van", "giao duc", "du an", "muc tieu",
  "gioi thieu", "mo ta", "so thich", "chung chi", "ngon ngu", "lien he",
  "thanh tuu",
];

const NAME_TITLE_STOP = new Set([
  "contact", "skills", "skill", "education", "experience", "projects", "project",
  "languages", "summary", "profile", "objective", "about", "certifications",
  "achievements", "awards", "references", "hobbies", "interests",
  "ky nang", "kinh nghiem", "hoc van", "giao duc", "du an", "muc tieu",
  "gioi thieu", "mo ta", "so thich", "chung chi", "ngon ngu", "lien he",
]);

function isSectionHeader(line: string): boolean {
  const l = stripDiacritics(line.trim().toLowerCase());
  if (l.length > 30) return false; // header ngan
  return SECTION_KEYWORDS.some((k) => l === k || l.startsWith(k + " ") || l.startsWith(k + ":"))
    || SECTION_KEYWORDS.some((k) => l === k);
}

function toItems(lines: string[]): ResumeSectionItem[] {
  const items: ResumeSectionItem[] = [];
  let current: ResumeSectionItem | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    // dong chua "Ngay - Ngay" / "..:.." / "10/2025 - 12/2025" -> bat dau item moi
    if (/[-–—]\s*(?:19|20)\d{2}/.test(line) || /(?:19|20)\d{2}\s*[-–—]/.test(line)) {
      if (current) items.push(current);
      current = { title: line, detail: "", lines: [line] };
      continue;
    }
    if (!current) current = { title: line, detail: "", lines: [line] };
    else {
      current.lines.push(line);
      current.detail = (current.detail ? current.detail + " " : "") + line;
    }
  }
  if (current) items.push(current);
  return items;
}

// Xay dung StructuredResume tu blocks + orderedText. Best-effort cho MVP;
// layout khong chac chan (hai cot) thi them LAYOUT_ORDER_UNCERTAIN.
export function buildStructuredResume(
  blocks: ResumeTextBlock[],
  orderedText: string,
): StructuredResume {
  const warnings: string[] = [];
  const { isTwoColumn } = partitionColumns(blocks);
  if (isTwoColumn) warnings.push(LAYOUT_ORDER_UNCERTAIN);

  const lines = orderedText.split("\n").map((l) => l.trim()).filter(Boolean);
  const result: StructuredResume = { skills: [], education: [], experience: [], projects: [], otherSections: [], warnings };

  // --- header: nhung dong dau truoc section dau tien (ten + chuc danh) ---
  const header: { name?: string; title?: string } = {};
  const firstSectionIdx = lines.findIndex((l) => isSectionHeader(l));
  const headerLines = firstSectionIdx < 0 ? lines : lines.slice(0, firstSectionIdx);
  const nonEmptyHeader = headerLines.filter(Boolean);
  if (nonEmptyHeader[0] && !NAME_TITLE_STOP.has(stripDiacritics(nonEmptyHeader[0].toLowerCase()))) {
    header.name = nonEmptyHeader[0];
    if (nonEmptyHeader[1]) header.title = nonEmptyHeader[1];
  }
  if (header.name || header.title) result.header = header;

  // --- contact: email/phone/links tu toan bo text (regex) ---
  const email = orderedText.match(/[\w.+-]+@[\w-]+\.[\w.-]+/i);
  const phone = orderedText.match(/(?:\+?84|0)\s?(?:3|5|7|8|9)(?:[\s.-]?\d){8}/);
  const links = [...new Set((orderedText.match(/https?:\/\/[^\s"'<>]+/gi) ?? []).map((u) => u.replace(/[.,;:)]+$/g, "")))];
  const contact: NonNullable<StructuredResume["contact"]> = { links };
  if (email) contact.email = email[0].replace(/[.,;:]+$/, "").toLowerCase();
  if (phone) contact.phone = phone[0].replace(/[^\d+]/g, "").replace(/^\+?84/, "0");
  if (contact.email || contact.phone || contact.links.length) result.contact = contact;

  // --- section bucketing ---
  let current: { title: string; lines: string[] } | null = null;
  const sections: { title: string; lines: string[] }[] = [];
  for (const line of lines) {
    if (isSectionHeader(line)) {
      if (current) sections.push(current);
      current = { title: line, lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);

  for (const sec of sections) {
    const key = stripDiacritics(sec.title.trim().toLowerCase());
    const body = sec.lines.join("\n");
    if (/skill|technical|tools|ky nang/.test(key)) {
      result.skills.push(...sec.lines.map((l) => l.trim()).filter(Boolean));
    } else if (/education|hoc van|giao duc/.test(key)) {
      result.education.push(...toItems(sec.lines));
    } else if (/experience|employment|work|kinh nghiem/.test(key)) {
      result.experience.push(...toItems(sec.lines));
    } else if (/project|du an/.test(key)) {
      result.projects.push(...toItems(sec.lines));
    } else if (/profile|summary|objective|about|muc tieu|gioi thieu|mo ta/.test(key)) {
      result.profile = body;
    } else if (/contact|lien he/.test(key)) {
      // da xu ly o tren
    } else {
      result.otherSections.push({ title: sec.title, items: toItems(sec.lines), lines: sec.lines });
    }
  }

  return result;
}

// ============================================================================
// P2.1 - spatial label/value (location). Tim block value gan block label.
// ============================================================================
// Tra ve block value gan nhat theo toa do cua block chua label (cung hang, hoac
// dong tren/duoi). Uu tien block o ben phai (value sau label), roi den gan nhat.
export function findValueNearLabel(
  blocks: ResumeTextBlock[],
  labels: string[],
): { value: string; confidence: "HIGH" | "MEDIUM" } | undefined {
  const norm = (s: string) => stripDiacritics(s.toLowerCase());
  const labelBlocks = blocks.filter((b) =>
    b.text.trim() && labels.some((l) => norm(b.text).includes(norm(l))),
  );
  if (labelBlocks.length === 0) return undefined;

  let best: { block: ResumeTextBlock; label: ResumeTextBlock; dist: number } | null = null;
  for (const lb of labelBlocks) {
    for (const b of blocks) {
      if (b === lb) continue;
      const t = b.text.trim();
      if (!t) continue;
      // khong lay chinh block label
      if (labels.some((l) => norm(t) === norm(l) || norm(t).startsWith(norm(l) + ":"))) continue;
      const dx = Math.abs(b.x - lb.x);
      const dy = Math.abs(b.y - lb.y);
      // cung hang hoac dong gan
      if (dy > Y_TOLERANCE * 4) continue;
      const dist = dx + dy;
      if (!best || dist < best.dist) best = { block: b, label: lb, dist };
    }
  }
  if (!best) return undefined;
  // Cung hang voi label (y gan) -> co bang chung khong gian => HIGH.
  // Value tren dong khac (vd value truoc label, nhin theo y) -> MEDIUM.
  const confidence: "HIGH" | "MEDIUM" =
    Math.abs(best.block.y - best.label.y) <= Y_TOLERANCE ? "HIGH" : "MEDIUM";
  return { value: best.block.text.trim(), confidence };
}
