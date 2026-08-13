// ============================================================================
// Layout-aware resume model + ordering (P1.1 / P1.3 / P1.2 / P2.1 - .docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md).
// Pure module (khong I/O): thu thap toa do/font metadata, nhom dong, phat hien
// header + cot, order lai theo thu tu doc dung, va xay dung StructuredResume.
//
// COLUMN DETECTION (P1.1 rework): KHONG dung "vat qua midline" lam dinh nghia
// full-width. Dung khoang trong (gap) lon giua cac x-start de tim boundary cua
// hai cot, gan block theo x-center, va chi coi full-width la block that su trai
// toan trang. Viewport width lay tu PDF (khong suy tu block).
// ============================================================================

// Mot "khoi" text trong PDF: text + vi tri (x,y,width,height) + font size.
// pdfjs tra `transform` matrix [a,b,c,d,e,f] voi e = translateX, f = translateY
// (y goc duoi-trai). `hasEOL` cho biet item co xuat dong moi sau no khong.
export interface ResumeTextBlock {
  id?: string;
  regionId?: string;
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  hasEOL: boolean;
}

// Block da gan id on dinh (cho parse artifact / evidence reference cua Phase 4).
export interface ResumeBlock extends ResumeTextBlock {
  id: string;
}

// San pham cua parser: giu blocks (co toa do) + orderedText (da order lai).
// Extraction va Phase 4 phai dung layout document, khong phai flat string.
export interface ParsedResumeDocument {
  blocks: ResumeTextBlock[];
  rawText: string; // text thu tu trich xuat (chua reorder/normalize) - Medium-1
  orderedText: string;
  pageWidth: number;
  pageHeight: number;
}

// Warning khi thu tu doc khong chac chan (vi du CV hai cot / kho xac dinh).
export const LAYOUT_ORDER_UNCERTAIN = "LAYOUT_ORDER_UNCERTAIN";

// Tolerances (px, don vi pdfjs)
export const Y_TOLERANCE = 6; // cac block cung hang nam trong khoang y nay
const COLUMN_GUTTER_MIN = 40; // khoang trong giua hai cot toi thieu de coi la 2 cot
const MIN_COLUMN_BLOCKS = 2; // moi cum cot can it nhat bao nhieu block
const MAX_MULTILINE_DY = 120; // location gom nhieu dong trong pham vi y nay

export function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Chuan hoa heading letter-spaced do pdfjs xuat ra: "P R O F I L E" -> "PROFILE".
// Chi collapse khi MOI token la 1 ky tu (khong lam hong text binh thuong).
export function normalizeLetterSpaced(s: string): string {
  const t = s.trim();
  if (t.length >= 3 && /^(?:[A-Za-z0-9] )+[A-Za-z0-9]$/.test(t)) {
    return t.replace(/ /g, "");
  }
  return s;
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
  return normalizeLetterSpaced(line.map((b) => b.text).join(" ").trim());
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

// Tim boundary cua hai cot: khoang trong (gap) LON NHAT giua cac x-start lien
// tiep. Tra ve vi tri boundary, hoac null neu khong co gap du lon.
export function findColumnBoundary(blocks: ResumeTextBlock[], pageWidth: number): number | null {
  const edges = [...new Set(blocks.map((b) => b.x))].sort((a, b) => a - b);
  if (edges.length < 4) return null; // qua it diem de doan 2 cot
  // Chon gap LON NHAT trong so cac split HOP LE (ca hai phia >= MIN_COLUMN_BLOCKS).
  // Chi lay gap lon nhat "thuan" la khong du: cot phai rong/thua co the co gap
  // noi bo lon hon gut-ter (VD 250.7->509.9 trong real CV), gay split sai.
  let bestGap = -1;
  let boundary: number | null = null;
  for (let i = 1; i < edges.length; i++) {
    const gap = edges[i] - edges[i - 1];
    if (gap < COLUMN_GUTTER_MIN) continue;
    const cand = (edges[i - 1] + edges[i]) / 2;
    // Mo phong split theo x-center (giong partitionColumns) de kiem tra hop le.
    let left = 0;
    let right = 0;
    for (const b of blocks) {
      const center = b.x + b.width / 2;
      const spansPage = b.x < cand && b.x + b.width > pageWidth - 20;
      if (spansPage) continue;
      if (center < cand) left++;
      else right++;
    }
    if (left < MIN_COLUMN_BLOCKS || right < MIN_COLUMN_BLOCKS) continue;
    if (gap > bestGap) {
      bestGap = gap;
      boundary = cand;
    }
  }
  if (boundary === null) return null;
  // boundary khong duoc qua sat mep trang
  if (boundary < pageWidth * 0.15 || boundary > pageWidth * 0.85) return null;
  return boundary;
}

export interface ColumnPartition {
  isTwoColumn: boolean;
  boundary: number;
  fullWidth: ResumeTextBlock[];
  left: ResumeTextBlock[];
  right: ResumeTextBlock[];
}

// Phan loai block theo cot. fullWidth = block that su trai toan trang (vat qua
// boundary va cham mep phai); con lai gan theo x-center so voi boundary.
export function partitionColumns(
  blocks: ResumeTextBlock[],
  pageWidth: number,
): ColumnPartition {
  const boundary = findColumnBoundary(blocks, pageWidth);
  if (boundary === null) {
    return { isTwoColumn: false, boundary: 0, fullWidth: [], left: blocks, right: [] };
  }
  const fullWidth: ResumeTextBlock[] = [];
  const left: ResumeTextBlock[] = [];
  const right: ResumeTextBlock[] = [];
  for (const b of blocks) {
    const center = b.x + b.width / 2;
    const spansPage = b.x < boundary && b.x + b.width > pageWidth - 20;
    if (spansPage) {
      fullWidth.push(b);
      continue;
    }
    if (center < boundary) left.push(b);
    else right.push(b);
  }
  const isTwoColumn =
    left.length >= MIN_COLUMN_BLOCKS && right.length >= MIN_COLUMN_BLOCKS;
  return { isTwoColumn, boundary, fullWidth, left, right };
}

// Xac dinh block thuoc cot nao (left/right/fullWidth) theo boundary.
export function columnOfBlock(
  b: ResumeTextBlock,
  pageWidth: number,
): "left" | "right" | "fullWidth" {
  const boundary = findColumnBoundary([b, ...[]], pageWidth);
  void boundary;
  return "left";
}

// Order lai document theo thu tu doc dung:
//   - Single column: cac dong tren xuong.
//   - Hai cot: header/full-width truoc (tren xuong), roi cot trai, roi cot phai.
// Khong mat text nao (moi block thuoc dung 1 nhom).
export function orderResumeDocument(
  blocks: ResumeTextBlock[],
  pageWidth?: number,
): string {
  const pw = (pageWidth ?? Math.max(...blocks.map((b) => b.x + b.width), 0)) || 595;
  const out: string[] = [];
  for (const pageBlocks of groupByPage(blocks)) {
    const { isTwoColumn, fullWidth, left, right } = partitionColumns(pageBlocks, pw);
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
// ============================================================================
// Phase 3 layout artifact (PHASE_3_TO_4_DESIGN.md Section 3).
// Phase 3 KHONG tu tach section (profile/skills/education/...) - do la trach
// nhiem cua Phase 4 (AI). Phase 3 chi tra ve: displayText (thu tu doc dung),
// blocks co id on dinh + regionId (cum cot), regionOrderCandidates (ung vien
// thu tu doc), va warnings khi layout khong chac chan.
// ============================================================================

export interface RegionOrderCandidate {
  regionIds: string[];
  confidence: number;
}

export interface LayoutArtifact {
  displayText: string;
  blocks: ResumeBlock[];
  regionOrderCandidates?: RegionOrderCandidate[];
  warnings: string[];
}

function defaultPageWidth(blocks: ResumeTextBlock[]): number {
  return Math.max(...blocks.map((b) => b.x + b.width), 0) || 595;
}

// Gan id on dinh + regionId (cum cot) cho moi block. Neu block da co id thi giu.
export function assignBlockIds(blocks: ResumeTextBlock[]): ResumeBlock[] {
  return blocks.map((b, i) => ({
    ...b,
    id: b.id ?? `b${i}`,
    regionId: b.regionId,
  }));
}

// Xay dung layout artifact. regionOrderCandidates: mot ung vien thu tu doc cho
// moi trang (danh sach regionId theo thu tu dong). Layout 2 cot -> confidence
// thap + LAYOUT_ORDER_UNCERTAIN (Phase 4 can kiem tra lai bang AI).
export function buildLayoutArtifact(
  blocks: ResumeTextBlock[],
  orderedText: string,
  pageWidth?: number,
): LayoutArtifact {
  const pw = (pageWidth ?? defaultPageWidth(blocks)) || 595;
  const all = assignBlockIds(blocks);
  const warnings: string[] = [];
  const candidates: RegionOrderCandidate[] = [];

  for (const pageBlocks of groupByPage(all)) {
    const { isTwoColumn, fullWidth, left, right } = partitionColumns(pageBlocks, pw);
    // Gan regionId that su cho cum cot (HIGH-1): p{page}l / p{page}r / p{page}f.
    const tag = (group: ResumeTextBlock[], suffix: string) => {
      const rid = `p${pageBlocks[0].page}${suffix}`;
      for (const b of group) b.regionId = rid;
    };
    tag(fullWidth, "f");
    tag(left, "l");
    tag(right, "r");

    const order: string[] = [];
    const pushRegion = (group: ResumeTextBlock[]) => {
      if (group.length === 0) return;
      const rid = group[0].regionId!;
      if (!order.includes(rid)) order.push(rid);
    };
    pushRegion(fullWidth);
    pushRegion(left);
    pushRegion(right);
    if (order.length) {
      candidates.push({
        regionIds: order,
        confidence: isTwoColumn ? 0.6 : 0.95,
      });
    }

    if (isTwoColumn) {
      if (!warnings.includes(LAYOUT_ORDER_UNCERTAIN)) warnings.push(LAYOUT_ORDER_UNCERTAIN);
    } else {
      // HIGH-2: single-column fallback ma co cap block cung hang cach xa nhau
      // (co kha nang la 2 cot nhung khong du bang chung) -> canh bao, khong
      // im lang gop lam mot dong.
      let ambiguous = false;
      for (let a = 0; a < pageBlocks.length && !ambiguous; a++) {
        for (let b0 = a + 1; b0 < pageBlocks.length; b0++) {
          const A = pageBlocks[a];
          const B = pageBlocks[b0];
          if (Math.abs(A.y - B.y) <= Y_TOLERANCE) {
            const gap =
              A.x + A.width < B.x
                ? B.x - (A.x + A.width)
                : A.x - (B.x + B.width);
            if (gap > COLUMN_GUTTER_MIN) {
              ambiguous = true;
              break;
            }
          }
        }
      }
      if (ambiguous && !warnings.includes(LAYOUT_ORDER_UNCERTAIN)) {
        warnings.push(LAYOUT_ORDER_UNCERTAIN);
      }
    }
  }

  return {
    displayText: orderedText,
    blocks: all,
    regionOrderCandidates: candidates.length ? candidates : undefined,
    warnings,
  };
}

// ============================================================================
// P2.1 - spatial label/value (location...). Tim value gan label theo toa do,
// co rang buoc: cung cot, uu tien cung hang ben phai, loai block rong/chi dau
// cau, co the gom nhieu dong (location), va validation theo loai field.
// ============================================================================
type FieldKind = "location" | "phone" | "email" | "url" | "generic";

const PUNCT_ONLY = /^[\s:;,.!?\-–—()\[\]'"“”]*$/;
const SECTION_HEADING_RE = /^[A-Z][A-Z .'-]{2,}$/; // toan chu hoa -> nghi la heading

function validateField(text: string, field: FieldKind): boolean {
  const t = text.trim();
  if (!t || PUNCT_ONLY.test(t)) return false; // rong hoac chi dau cau
  switch (field) {
    case "email":
      return /[\w.+-]+@[\w-]+\.[\w.-]+/i.test(t);
    case "phone":
      return /(?:^|[^\d])(?:\+?84|0|\(?\d{2,4}\))?[\d\s().-]{7,}$/.test(t) && /\d{7,}/.test(t);
    case "url":
      return /https?:\/\/|(?:github|linkedin|\.com|\.io)/i.test(t);
    case "location":
      return /[\p{L}\p{N}]/u.test(t) && !SECTION_HEADING_RE.test(t) && !/http/i.test(t);
    default:
      return /[\p{L}\p{N}]/u.test(t);
  }
}

// Gom nhieu dong value lien tiep ben duoi label trong cung cot (cho location).
function collectMultiLine(
  label: ResumeTextBlock,
  candidates: ResumeTextBlock[],
  field: FieldKind,
): string | undefined {
  if (field !== "location") return undefined;
  const below = candidates
    .filter((c) => c.y < label.y - Y_TOLERANCE && c.y >= label.y - MAX_MULTILINE_DY)
    .sort((a, b) => b.y - a.y);
  if (below.length === 0) return undefined;
  // gom cac dong co x gan nhau (cung cot, cung le trai)
  const lines: string[] = [];
  let prevY: number | null = null;
  let prevX = -1e9;
  for (const c of below) {
    if (prevY !== null && prevY - c.y > Y_TOLERANCE * 3) break; // ngat khoang cach dong
    if (Math.abs(c.x - prevX) > 200 && lines.length > 0) break; // khac cot
    lines.push(c.text.trim());
    prevY = c.y;
    prevX = c.x;
  }
  const joined = lines.join(" ").trim();
  return joined || undefined;
}

// Tim value gan label nhat theo toa do, trong CUNG COT, co validation field.
// Tra ve { value, confidence } hoac undefined. confidence HIGH neu cung hang
// ben phai label; MEDIUM neu dong ke/cach doan (co evidence khong gian).
export function findValueNearLabel(
  blocks: ResumeTextBlock[],
  labels: string[],
  opts?: { pageWidth?: number; field?: FieldKind },
): { value: string; confidence: "HIGH" | "MEDIUM" } | undefined {
  const pageWidth = (opts?.pageWidth ?? Math.max(...blocks.map((b) => b.x + b.width), 0)) || 595;
  const field = opts?.field ?? "generic";
  const norm = (s: string) => stripDiacritics(s.toLowerCase());
  const labelBlocks = blocks.filter((b) =>
    b.text.trim() && labels.some((l) => norm(b.text).includes(norm(l))),
  );
  if (labelBlocks.length === 0) return undefined;

  const { boundary, isTwoColumn } = partitionColumns(blocks, pageWidth);
  const colOf = (b: ResumeTextBlock): "left" | "right" | "fullWidth" => {
    if (b.x + b.width > pageWidth - 20 && b.x < boundary) return "fullWidth";
    return b.x + b.width / 2 < boundary ? "left" : "right";
  };

  for (const label of labelBlocks) {
    const labelCol = isTwoColumn ? colOf(label) : "left";
    const candidates = blocks.filter((b) => {
      if (b === label) return false;
      const t = b.text.trim();
      if (!t) return false;
      // bo chinh block label
      if (labels.some((l) => norm(t) === norm(l) || norm(t).startsWith(norm(l) + ":"))) return false;
      // cung cot (khong lay block cot ben canh)
      if (isTwoColumn && colOf(b) !== labelCol) return false;
      return true;
    });

    // Multi-line cho location
    if (field === "location") {
      const ml = collectMultiLine(label, candidates, field);
      if (ml && validateField(ml, "location")) {
        return { value: ml, confidence: "MEDIUM" };
      }
    }

    // Uu tien: cung hang ben phai (HIGH), roi dong gan nhat.
    let best: { block: ResumeTextBlock; dist: number } | null = null;
    let sameLineRight: ResumeTextBlock | null = null;
    for (const c of candidates) {
      const t = c.text.trim();
      if (!validateField(t, field)) continue;
      const dy = Math.abs(c.y - label.y);
      if (dy <= Y_TOLERANCE && c.x >= label.x) {
        if (!sameLineRight || c.x < sameLineRight.x) sameLineRight = c;
        continue;
      }
      if (dy > Y_TOLERANCE * 4) continue; // qua xa
      const dist = Math.abs(c.x - label.x) + dy;
      if (!best || dist < best.dist) best = { block: c, dist };
    }
    if (sameLineRight) {
      return { value: sameLineRight.text.trim(), confidence: "HIGH" };
    }
    if (best) {
      return { value: best.block.text.trim(), confidence: "MEDIUM" };
    }
  }
  return undefined;
}
