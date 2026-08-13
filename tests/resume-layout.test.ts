// Layout-aware parsing tests (P1.1 / P1.2 / P2.1 / P2.3 rework) +
// Phase 3 output contract (PHASE_3_TO_4_DESIGN.md Section 3).
import { describe, it, expect } from "vitest";
import {
  partitionColumns,
  orderResumeDocument,
  buildLayoutArtifact,
  findValueNearLabel,
  normalizeLetterSpaced,
  LAYOUT_ORDER_UNCERTAIN,
  type ResumeTextBlock,
} from "@/domain/resume-layout";
import { parsePdfDocument } from "@/infrastructure/parsing/resume-parser";
import { makeTwoColumnPdf } from "./fixtures";

// Real regression CV viewport width (A4): 595.5
const PAGE_W = 595.5;

const blk = (partial: Partial<ResumeTextBlock>): ResumeTextBlock => ({
  page: 0,
  text: "",
  x: 0,
  y: 0,
  width: 0,
  height: 12,
  fontSize: 12,
  hasEOL: true,
  ...partial,
});

describe("normalizeLetterSpaced (P1.2)", () => {
  it("collapse letter-spaced headings", () => {
    expect(normalizeLetterSpaced("P R O F I L E")).toBe("PROFILE");
    expect(normalizeLetterSpaced("T E C H S K I L L S")).toBe("TECHSKILLS");
    expect(normalizeLetterSpaced("E D U C A T I O N")).toBe("EDUCATION");
    expect(normalizeLetterSpaced("P R O J E C T S")).toBe("PROJECTS");
  });
  it("khong lam hong text binh thuong", () => {
    expect(normalizeLetterSpaced("Teamwork")).toBe("Teamwork");
    expect(normalizeLetterSpaced("Effective Communication")).toBe("Effective Communication");
  });
});

describe("partitionColumns - real geometry (P1.1 rework)", () => {
  it("phat hien hai cot tu gap cua x-start (khong dung midpoint crossing)", () => {
    // CONTACT (trai) va PROFILE (phai) cung y - khong duoc ghep 1 dong
    const blocks = [
      blk({ text: "C O N T A C T", x: 33.7, y: 659.8, width: 81.1, fontSize: 14 }),
      blk({ text: "Teamwork", x: 40.4, y: 210.2, width: 46.6 }),
      blk({ text: "P R O F I L E", x: 250.7, y: 659.8, width: 99.5, fontSize: 14 }),
      blk({ text: "THÂN V", x: 250.7, y: 770.3, width: 104, fontSize: 27 }),
      blk({ text: "2023-2026", x: 509.9, y: 528.9, width: 49.1 }),
    ];
    const r = partitionColumns(blocks, PAGE_W);
    expect(r.isTwoColumn).toBe(true);
    expect(r.left.map((b) => b.text)).toContain("C O N T A C T");
    expect(r.right.map((b) => b.text)).toContain("P R O F I L E");
    expect(r.right.map((b) => b.text)).toContain("THÂN V");
  });

  it("single column khong coi la hai cot", () => {
    const blocks = [
      blk({ text: "A", x: 72, y: 740, width: 200 }),
      blk({ text: "B", x: 72, y: 720, width: 200 }),
      blk({ text: "C", x: 72, y: 700, width: 200 }),
      blk({ text: "D", x: 72, y: 680, width: 200 }),
    ];
    expect(partitionColumns(blocks, PAGE_W).isTwoColumn).toBe(false);
  });
});

describe("orderResumeDocument - real geometry (P1.1)", () => {
  it("hai cot: cot trai truoc cot phai, khong xen dong, name truoc profile", () => {
    const blocks = [
      blk({ text: "C O N T A C T", x: 33.7, y: 659.8, width: 81.1, fontSize: 14 }),
      blk({ text: "Teamwork", x: 40.4, y: 210.2, width: 46.6 }),
      blk({ text: "P R O F I L E", x: 250.7, y: 659.8, width: 99.5, fontSize: 14 }),
      blk({ text: "THÂN V", x: 250.7, y: 770.3, width: 104, fontSize: 27 }),
      blk({ text: "2023-2026", x: 509.9, y: 528.9, width: 49.1 }),
    ];
    const out = orderResumeDocument(blocks, PAGE_W);
    const lines = out.split("\n").filter(Boolean);
    // khong ghep CONTACT (trai) + PROFILE (phai) cung dong
    expect(lines.includes("CONTACT PROFILE")).toBe(false);
    expect(lines.includes("C O N T A C T")).toBe(false); // da normalize
    expect(lines.includes("CONTACT")).toBe(true);
    expect(lines.includes("PROFILE")).toBe(true);
    // name (phai, y cao) truoc PROFILE trong cot phai
    const nameIdx = lines.indexOf("THÂN V");
    const profIdx = lines.indexOf("PROFILE");
    expect(nameIdx).toBeGreaterThan(-1);
    expect(profIdx).toBeGreaterThan(nameIdx);
    // contact (trai) in truoc name (khong xen giua phai-column)
    expect(lines.indexOf("CONTACT")).toBeLessThan(nameIdx);
  });

  it("single column: giu thu tu tren xuong", () => {
    const blocks = [
      blk({ text: "Ten", x: 72, y: 740, width: 60 }),
      blk({ text: "Kinh nghiem", x: 72, y: 700, width: 60 }),
      blk({ text: "Chi tiet", x: 72, y: 680, width: 60 }),
    ];
    expect(orderResumeDocument(blocks, PAGE_W)).toBe("Ten\nKinh nghiem\nChi tiet");
  });
});

describe("buildLayoutArtifact - Phase 3 output contract", () => {
  const twoCol = () => [
    blk({ page: 1, text: "C O N T A C T", x: 33.7, y: 659.8, width: 81.1, fontSize: 14 }),
    blk({ page: 1, text: "Teamwork", x: 40.4, y: 210.2, width: 46.6 }),
    blk({ page: 1, text: "P R O F I L E", x: 250.7, y: 659.8, width: 99.5, fontSize: 14 }),
    blk({ page: 1, text: "THÂN V", x: 250.7, y: 770.3, width: 104, fontSize: 27 }),
    blk({ page: 1, text: "2023-2026", x: 509.9, y: 528.9, width: 49.1 }),
  ];

  it("two-column: LAYOUT_ORDER_UNCERTAIN + regionIds that su (p1l/p1r) + candidate", () => {
    const ordered = orderResumeDocument(twoCol(), PAGE_W);
    const art = buildLayoutArtifact(twoCol(), ordered, PAGE_W);
    expect(art.warnings).toContain(LAYOUT_ORDER_UNCERTAIN);
    // moi block co id on dinh
    expect(art.blocks.every((b) => !!b.id)).toBe(true);
    // regionId duoc gan that su cho tung cot
    const leftRegion = art.blocks.filter((b) => b.text === "C O N T A C T")[0]?.regionId;
    const rightRegion = art.blocks.filter((b) => b.text === "P R O F I L E")[0]?.regionId;
    expect(leftRegion).toBe("p1l");
    expect(rightRegion).toBe("p1r");
    expect(art.regionOrderCandidates?.length).toBeGreaterThan(0);
    const cand = art.regionOrderCandidates?.[0];
    expect(cand?.regionIds).toContain("p1l");
    expect(cand?.regionIds).toContain("p1r");
    expect(cand?.confidence).toBe(0.6);
  });

  it("no-lost-text: moi block text xuat hien trong displayText (bo space)", () => {
    const blocks = twoCol();
    const ordered = orderResumeDocument(blocks, PAGE_W);
    const art = buildLayoutArtifact(blocks, ordered, PAGE_W);
    const norm = (x: string) => x.replace(/\s+/g, "");
    const d = norm(art.displayText);
    for (const b of blocks) {
      const t = b.text.trim();
      if (t.length >= 2) expect(d).toContain(norm(t));
    }
  });

  it("single-column khong co warning layout", () => {
    const blocks = [
      blk({ text: "A", x: 72, y: 740, width: 200 }),
      blk({ text: "B", x: 72, y: 720, width: 200 }),
    ];
    const art = buildLayoutArtifact(blocks, orderResumeDocument(blocks, PAGE_W), PAGE_W);
    expect(art.warnings).not.toContain(LAYOUT_ORDER_UNCERTAIN);
  });

  it("ambiguous: single-column fallback nhung co block cung hang cach xa -> warning", () => {
    // Chi 1 block ben trai -> khong du MIN_COLUMN_BLOCKS -> fallback single,
    // nhung co cap cung hang cach xa -> phai canh bao (khong im lang merge).
    const blocks = [
      blk({ text: "LONELY", x: 30, y: 700, width: 80 }),
      blk({ text: "MAIN LINE A", x: 260, y: 700, width: 150 }),
      blk({ text: "MAIN LINE B", x: 260, y: 680, width: 150 }),
    ];
    const art = buildLayoutArtifact(blocks, orderResumeDocument(blocks, PAGE_W), PAGE_W);
    expect(art.warnings).toContain(LAYOUT_ORDER_UNCERTAIN);
  });
});

describe("findValueNearLabel - P2.1 spatial", () => {
  it("cung cot, cung hang ben phai -> HIGH", () => {
    const blocks = [
      blk({ text: "Địa chỉ:", x: 52, y: 586, width: 36 }),
      blk({ text: "Da Nang", x: 120, y: 586, width: 60 }),
    ];
    const r = findValueNearLabel(blocks, ["địa chỉ", "dia chi", "address", "location"], { pageWidth: PAGE_W, field: "location" });
    expect(r?.value).toBe("Da Nang");
    expect(r?.confidence).toBe("HIGH");
  });

  it("khong chon value tu cot ben canh", () => {
    const blocks = [
      blk({ text: "Địa chỉ:", x: 52, y: 586, width: 36 }),
      blk({ text: "C O N T A C T", x: 250.7, y: 659.8, width: 81.1, fontSize: 14 }),
      blk({ text: "Da Nang", x: 40, y: 586, width: 60 }),
    ];
    const r = findValueNearLabel(blocks, ["địa chỉ", "dia chi", "address", "location"], { pageWidth: PAGE_W, field: "location" });
    expect(r?.value).toBe("Da Nang");
    expect(r?.value).not.toContain("CONTACT");
  });

  it("gom nhieu dong location ben duoi label", () => {
    const blocks = [
      blk({ text: "Address", x: 52.5, y: 586.1, width: 36 }),
      blk({ text: "53/78 đường số 4,Bình Tân,", x: 33.1, y: 572.0, width: 123 }),
      blk({ text: "TP.Hồ Chí Minh", x: 33.1, y: 560.8, width: 70 }),
    ];
    const r = findValueNearLabel(blocks, ["address", "location", "địa chỉ", "dia chi"], { pageWidth: PAGE_W, field: "location" });
    expect(r?.value).toContain("TP.Hồ Chí Minh");
    expect(r?.value).toContain("53/78");
    expect(r?.confidence).toBe("MEDIUM");
  });

  it("block chi dau cau khong duoc chon", () => {
    const blocks = [
      blk({ text: "Github:", x: 53.9, y: 535.9, width: 33 }),
      blk({ text: ":", x: 88.7, y: 535.9, width: 2.5 }),
      blk({ text: "github.com/thantrong", x: 34.5, y: 521.6, width: 97 }),
    ];
    const r = findValueNearLabel(blocks, ["github"], { pageWidth: PAGE_W, field: "url" });
    expect(r?.value).toBe("github.com/thantrong");
    expect(r?.value).not.toBe(":");
  });
});

describe("parsePdfDocument - two-column PDF fixture (P2.3)", () => {
  it("order lai: sidebar trai truoc cot phai, khong mat text, rawText co", async () => {
    const doc = await parsePdfDocument(makeTwoColumnPdf());
    const lines = doc.orderedText.split("\n").filter((l) => l.trim().length > 0);
    // pdfjs hong dau tieng Viet voi font khong nhung -> match ASCII substring
    const email = lines.findIndex((l) => l.toLowerCase().includes("email"));
    const exp = lines.findIndex((l) => l.toUpperCase().includes("KINH"));
    expect(email).toBeGreaterThan(-1);
    expect(exp).toBeGreaterThan(-1);
    expect(exp).toBeGreaterThan(email); // cot trai (Email) truoc cot phai (KINH)
    for (const t of ["NGUYEN VAN A", "TypeScript", "2020", "2019"]) {
      expect(doc.orderedText).toContain(t);
    }
    // Medium-1: rawText la thu tu trich xuat (khong rong, khong mat noi dung)
    expect(doc.rawText.length).toBeGreaterThan(0);
    expect(doc.rawText).toContain("NGUYEN VAN A");
  });
});
