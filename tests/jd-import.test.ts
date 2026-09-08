// Phase 7 - Nhap nhanh JD co san: service text + file (mock AI provider).
import { describe, it, expect, vi, beforeEach } from "vitest";

// vi.mock hoisted len dau file -> mock fn phai tao qua vi.hoisted
const { parseJobDescriptionMock, transcribeDocumentMock, parsePdfTextMock } = vi.hoisted(() => ({
  parseJobDescriptionMock: vi.fn(),
  transcribeDocumentMock: vi.fn(),
  parsePdfTextMock: vi.fn(),
}));

vi.mock("@/infrastructure/ai", () => ({
  getAiProvider: vi.fn(async () => ({
    metadata: () => ({ supportsVision: true }),
    parseJobDescription: parseJobDescriptionMock,
    transcribeDocument: transcribeDocumentMock,
  })),
  AiProviderError: class extends Error {
    constructor(
      public readonly code: string,
      message: string,
    ) { super(message); }
  },
}));

vi.mock("@/infrastructure/parsing/resume-parser", () => ({
  parsePdfText: parsePdfTextMock,
}));

import { resetDb, createUser } from "./helpers";
import {
  importJdFromTextForUser,
  importJdFromFileForUser,
  JD_TEXT_MIN,
} from "@/services/jd-import.service";
import type { AuthContext } from "@/services/job.service";

const LONG_TEXT = "Tuyen Thuc tap sinh Backend phat trien he thong web cua cong ty, lam viec toan thoi gian tai van phong TP.HCM cung mentor.".repeat(2);

describe("nhap nhanh JD (Phase 7)", () => {
  let ctx: AuthContext;

  beforeEach(async () => {
    vi.clearAllMocks();
    await resetDb();
    const u = await createUser("jd-imp@test.dev", "RECRUITER");
    ctx = { id: u.id, role: "RECRUITER" };
  });

  it("text hop le -> draft chuan hoa dung cac truong", async () => {
    parseJobDescriptionMock.mockResolvedValue({
      title: "Thuc tap sinh Backend",
      department: "Nam Phuong So",
      level: "INTERN",
      responsibilities: "Ho tro xay dung API",
      requirements: "OOP, cau truc du lieu",
      benefits: "Phu cap theo nang luc",
      location: "Tan Binh, TP.HCM",
      workType: "AT_OFFICE",
      salaryMin: 3,
      salaryMax: 5,
      applicationDeadline: "2026-12-31",
      requiredSkills: ["C#"],
      niceToHaveSkills: [".NET"],
      minYearsExperience: 0,
      warnings: ["Khong tim thay han nop ho so"],
    });
    const draft = await importJdFromTextForUser(ctx, LONG_TEXT);
    expect(draft.title).toBe("Thuc tap sinh Backend");
    expect(draft.level).toBe("INTERN");
    expect(draft.salaryMin).toBe(3);
    expect(draft.applicationDeadline).toBe("2026-12-31");
    expect(draft.requiredSkills).toEqual(["C#"]);
    expect(draft.warnings).toContain("Khong tim thay han nop ho so");
    expect(draft.source).toBe("text");
  });

  it("text qua ngan -> JD_TEXT_TOO_SHORT, khong goi AI", async () => {
    await expect(importJdFromTextForUser(ctx, "qua ngan")).rejects.toThrow("JD_TEXT_TOO_SHORT");
    expect(parseJobDescriptionMock).not.toHaveBeenCalled();
  });

  it("AI tra shape sai -> JD_PARSE_FAILED", async () => {
    parseJobDescriptionMock.mockResolvedValue({ title: 123 });
    await expect(importJdFromTextForUser(ctx, LONG_TEXT)).rejects.toThrow("JD_PARSE_FAILED");
  });

  it("file khong phai pdf/anh -> UNSUPPORTED_FILE_TYPE", async () => {
    const fake = Buffer.from("PK\x03\x04 khong phai pdf/anh, day la docx");
    await expect(
      importJdFromFileForUser(ctx, { buffer: fake, mimeType: "application/msword" }),
    ).rejects.toThrow("UNSUPPORTED_FILE_TYPE");
  });

  it("pdf co text layer -> dung parsePdfText, khong OCR", async () => {
    parsePdfTextMock.mockResolvedValue(LONG_TEXT);
    parseJobDescriptionMock.mockResolvedValue(validModel());
    const pdf = Buffer.from("%PDF-1.7 fake noi dung");
    const draft = await importJdFromFileForUser(ctx, { buffer: pdf, mimeType: "application/pdf" });
    expect(parsePdfTextMock).toHaveBeenCalledOnce();
    expect(transcribeDocumentMock).not.toHaveBeenCalled();
    expect(draft.source).toBe("file");
  });

  it("pdf scan khong co text -> fallback OCR (supportsVision)", async () => {
    parsePdfTextMock.mockResolvedValue("");
    transcribeDocumentMock.mockResolvedValue(LONG_TEXT);
    parseJobDescriptionMock.mockResolvedValue(validModel());
    const pdf = Buffer.from("%PDF-1.7 scan");
    const draft = await importJdFromFileForUser(ctx, { buffer: pdf, mimeType: "application/pdf" });
    expect(transcribeDocumentMock).toHaveBeenCalledOnce();
    expect(draft.warnings.join(" ")).toContain("không có lớp văn bản");
  });

  it("anh png -> OCR truc tiep", async () => {
    transcribeDocumentMock.mockResolvedValue(LONG_TEXT);
    parseJobDescriptionMock.mockResolvedValue(validModel());
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const draft = await importJdFromFileForUser(ctx, { buffer: png, mimeType: "image/png" });
    expect(transcribeDocumentMock).toHaveBeenCalledOnce();
    expect(draft.source).toBe("file");
  });

  it("OCR tra [NO_TEXT] -> JD_FILE_UNREADABLE", async () => {
    parsePdfTextMock.mockResolvedValue("");
    transcribeDocumentMock.mockResolvedValue("[NO_TEXT]");
    const pdf = Buffer.from("%PDF-1.7 scan trong");
    await expect(
      importJdFromFileForUser(ctx, { buffer: pdf, mimeType: "application/pdf" }),
    ).rejects.toThrow("JD_FILE_UNREADABLE");
  });
});

function validModel() {
  return {
    title: "JD tu tep",
    department: null,
    level: null,
    responsibilities: null,
    requirements: null,
    benefits: null,
    location: null,
    workType: null,
    salaryMin: null,
    salaryMax: null,
    applicationDeadline: null,
    requiredSkills: [],
    niceToHaveSkills: [],
    minYearsExperience: null,
    warnings: [],
  };
}

// dam bao bien dung duoc trong test (tranh unused)
void JD_TEXT_MIN;
