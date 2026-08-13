// Layout-aware parsing tests (P1.1 / P1.3 / P2.1 / P2.3).
import { describe, it, expect } from "vitest";
import {
  partitionColumns,
  orderResumeDocument,
  buildStructuredResume,
  findValueNearLabel,
  LAYOUT_ORDER_UNCERTAIN,
  type ResumeTextBlock,
} from "@/domain/resume-layout";
import { parsePdfDocument } from "@/infrastructure/parsing/resume-parser";
import { makeTwoColumnPdf } from "./fixtures";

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

describe("partitionColumns", () => {
  it("phat hien hai cot khi co gutter > 40", () => {
    const blocks = [
      blk({ text: "NGUYEN VAN A", x: 200, y: 740, width: 200 }), // full-width (vat qua mid 225)
      blk({ text: "Email: a@b.com", x: 40, y: 600, width: 100 }), // left
      blk({ text: "KINH NGHIEM", x: 330, y: 620, width: 120 }), // right
    ];
    const r = partitionColumns(blocks);
    expect(r.isTwoColumn).toBe(true);
    expect(r.fullWidth.map((b) => b.text)).toEqual(["NGUYEN VAN A"]);
    expect(r.left.map((b) => b.text)).toEqual(["Email: a@b.com"]);
    expect(r.right.map((b) => b.text)).toEqual(["KINH NGHIEM"]);
  });

  it("single column khong coi la hai cot", () => {
    const blocks = [
      blk({ text: "A", x: 72, y: 740, width: 200 }),
      blk({ text: "B", x: 72, y: 720, width: 200 }),
    ];
    expect(partitionColumns(blocks).isTwoColumn).toBe(false);
  });
});

describe("orderResumeDocument", () => {
  it("hai cot: header truoc, roi cot trai, roi cot phai (khong mat text)", () => {
    const blocks = [
      blk({ text: "NGUYEN VAN A", x: 200, y: 740, width: 200 }),
      blk({ text: "Email: a@b.com", x: 40, y: 600, width: 100 }),
      blk({ text: "Ky nang", x: 40, y: 580, width: 60 }),
      blk({ text: "KINH NGHIEM", x: 330, y: 620, width: 120 }),
      blk({ text: "Cong ty A - 2020 - 2023", x: 330, y: 600, width: 150 }),
    ];
    const out = orderResumeDocument(blocks);
    const lines = out.split("\n");
    expect(lines[0]).toBe("NGUYEN VAN A"); // header truoc
    const leftIdx = lines.indexOf("Email: a@b.com");
    const leftIdx2 = lines.indexOf("Ky nang");
    const rightIdx = lines.indexOf("KINH NGHIEM");
    expect(leftIdx).toBeGreaterThan(-1);
    expect(leftIdx2).toBeGreaterThan(leftIdx);
    expect(rightIdx).toBeGreaterThan(leftIdx2); // cot trai truoc cot phai
    // khong mat text nao
    for (const t of ["NGUYEN VAN A", "Email: a@b.com", "Ky nang", "KINH NGHIEM", "Cong ty A - 2020 - 2023"]) {
      expect(out).toContain(t);
    }
  });

  it("single column: giu thu tu tren xuong", () => {
    const blocks = [
      blk({ text: "Ten", x: 72, y: 740, width: 60 }),
      blk({ text: "Kinh nghiem", x: 72, y: 700, width: 60 }),
      blk({ text: "Chi tiet", x: 72, y: 680, width: 60 }),
    ];
    expect(orderResumeDocument(blocks)).toBe("Ten\nKinh nghiem\nChi tiet");
  });
});

describe("buildStructuredResume", () => {
  it("gom section + them LAYOUT_ORDER_UNCERTAIN cho CV hai cot", () => {
    const blocks = [
      blk({ text: "NGUYEN VAN A - FRONTEND", x: 200, y: 740, width: 200 }),
      blk({ text: "Ky nang", x: 40, y: 600, width: 60 }),
      blk({ text: "TypeScript", x: 40, y: 580, width: 80 }),
      blk({ text: "Kinh nghiem", x: 330, y: 620, width: 100 }),
      blk({ text: "Cong ty A - 2020 - 2023", x: 330, y: 600, width: 140 }),
    ];
    const ordered = orderResumeDocument(blocks);
    const s = buildStructuredResume(blocks, ordered);
    expect(s.warnings).toContain(LAYOUT_ORDER_UNCERTAIN);
    expect(s.header?.name).toBe("NGUYEN VAN A - FRONTEND");
    expect(s.skills).toContain("TypeScript");
    expect(s.experience.length).toBeGreaterThan(0);
  });

  it("single column khong bao LAYOUT_ORDER_UNCERTAIN", () => {
    const blocks = [
      blk({ text: "Ten", x: 72, y: 740, width: 60 }),
      blk({ text: "Kinh nghiem", x: 72, y: 700, width: 60 }),
      blk({ text: "Cong ty A - 2020", x: 72, y: 680, width: 100 }),
    ];
    const s = buildStructuredResume(blocks, orderResumeDocument(blocks));
    expect(s.warnings).not.toContain(LAYOUT_ORDER_UNCERTAIN);
  });
});

describe("findValueNearLabel (P2.1 spatial)", () => {
  it("cung hang -> HIGH", () => {
    const blocks = [
      blk({ text: "Địa chỉ:", x: 40, y: 560, width: 60 }),
      blk({ text: "Da Nang", x: 120, y: 560, width: 60 }),
    ];
    const r = findValueNearLabel(blocks, ["address", "location", "địa chỉ", "dia chi"]);
    expect(r?.value).toBe("Da Nang");
    expect(r?.confidence).toBe("HIGH");
  });

  it("khac dong (dong gan) -> MEDIUM", () => {
    const blocks = [
      blk({ text: "Địa chỉ:", x: 40, y: 560, width: 60 }),
      blk({ text: "Da Nang", x: 120, y: 540, width: 60 }),
    ];
    const r = findValueNearLabel(blocks, ["address", "location", "địa chỉ", "dia chi"]);
    expect(r?.value).toBe("Da Nang");
    expect(r?.confidence).toBe("MEDIUM");
  });
});

describe("parsePdfDocument - two-column PDF (P2.3, Canva bug)", () => {
  it("order lai: header truoc, sidebar trai truoc cot phai, khong mat text", async () => {
    const doc = await parsePdfDocument(makeTwoColumnPdf());
    const lines = doc.orderedText.split("\n").filter((l) => l.trim().length > 0);
    expect(lines[0]).toBe("NGUYEN VAN A - FRONTEND ENGINEER"); // header full-width dau tien
    // sidebar trai (Email/Ky nang) dung truoc cot phai (KINH NGHIEM)
    // pdfjs lam hong dau tieng Viet voi font khong nhung (Helvetica):
    // "KINH NGHIỆM" -> "KINH NGHI˘M". Match ASCII substring cho on dinh.
    const email = lines.findIndex((l) => l.toLowerCase().includes("email"));
    const exp = lines.findIndex((l) => l.toUpperCase().includes("KINH"));
    expect(email).toBeGreaterThan(-1);
    expect(exp).toBeGreaterThan(-1);
    expect(exp).toBeGreaterThan(email); // cot trai (Email) truoc cot phai (KINH NGHIEM)
    // khong mat text (dung token ASCII on dinh vi pdfjs hong dau tieng Viet)
    for (const t of ["NGUYEN VAN A", "TypeScript", "2020", "2019"]) {
      expect(doc.orderedText).toContain(t);
    }
  });
});
