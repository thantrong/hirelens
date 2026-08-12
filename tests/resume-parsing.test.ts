import { describe, it, expect } from "vitest";
import {
  cleanParsedText,
  extractCandidateInfo,
  isUnknownName,
} from "@/domain/resume-parsing";

describe("cleanParsedText", () => {
  it("chuyen CRLF -> LF va trim cuoi dong (giu thut dau dong)", () => {
    const out = cleanParsedText("a\r\n b \r\n  c  ");
    expect(out).toBe("a\n b\n  c");
  });

  it("gop 3+ dong trong -> 1 va trim hai dau", () => {
    const out = cleanParsedText("\n\n\n  hello\n\n\n\nworld  \n\n");
    expect(out).toBe("hello\n\nworld");
  });

  it("gioi han do dai toi da", () => {
    const out = cleanParsedText("x".repeat(1000), 100);
    expect(out.length).toBe(100);
  });
});

describe("isUnknownName", () => {
  it("nhan dien placeholder", () => {
    expect(isUnknownName("Unknown Candidate")).toBe(true);
    expect(isUnknownName("unknown candidate")).toBe(true);
    expect(isUnknownName("")).toBe(true);
    expect(isUnknownName("n/a")).toBe(true);
  });
  it("khong nhan nham ten that", () => {
    expect(isUnknownName("Nguyen Van A")).toBe(false);
    expect(isUnknownName("Tran Thi B")).toBe(false);
  });
});

describe("extractCandidateInfo", () => {
  it("trich email + phone + ten tu CV mau (ten o dau)", () => {
    const info = extractCandidateInfo(
      `NGUYEN VAN A
Ho Chi Minh, Viet Nam
Email: a.nguyen@example.com
Phone: 0912 345 678

KINH NGHIEM
Frontend Engineer - ABC (2021 - nay)`,
    );
    expect(info.email).toBe("a.nguyen@example.com");
    expect(info.phone).toBe("0912345678");
    expect(info.fullName).toBe("NGUYEN VAN A");
  });

  it("khong lay 'C O N T A C T' lam ten (artifact pdfjs)", () => {
    const info = extractCandidateInfo("C O N T A C T   S O F T\nTeamwork");
    expect(info.fullName).toBeUndefined();
  });

  it("chuan hoa so +84 ve dang 0", () => {
    const info = extractCandidateInfo("Phone: +84 912 345 678\nMot so dong khac");
    expect(info.phone).toBe("0912345678");
  });

  it("dong chua so khong bi coi la ten", () => {
    const info = extractCandidateInfo("PHONE: 0775-740-390\n\n123 Main St");
    expect(info.fullName).toBeUndefined();
    expect(info.phone).toBe("0775740390");
  });

  it("khong co email/phone -> undefined", () => {
    const info = extractCandidateInfo(
      "Van ban CV chi co mo ta kinh nghiem, khong kem thong tin lien lac",
    );
    expect(info.email).toBeUndefined();
    expect(info.phone).toBeUndefined();
  });
});
