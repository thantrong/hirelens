// P1.2: Integration test cho Resume Parsing service (workflow + RBAC + retry).
// P2.1: Unexpected persistence failure -> PARSE_STORE_FAILED + ResumeFile FAILED.
// Chay tren test DB rieng (hirelens_test) - global-setup da chay migration.
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { parseResume, parseResumeInternal } from "@/services/parse.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { MIME_PDF, MIME_DOCX } from "@/infrastructure/parsing/resume-parser";
import {
  resetDb,
  createUser,
  createJob,
  createApplication,
  authCtx,
} from "./helpers";
import { makePdf, makeEmptyPdf, makeDocx } from "./fixtures";

// Candidate mac dinh KHONG co contact (fullName placeholder) de parser fill duoc.
async function setupApp(
  ownerId: string,
  opts: { status?: string; candidateEmail?: string } = {},
) {
  const job = await createJob(ownerId, "FE Engineer");
  const candidate = await prisma.candidate.create({
    data: {
      fullName: "Unknown Candidate",
      email: opts.candidateEmail ?? null,
      phone: null,
      location: null,
    },
  });
  const app = await createApplication(job.id, candidate.id, opts.status ?? "UPLOADED");
  return { job, candidate, app };
}

async function attachResume(
  appId: string,
  userId: string,
  buffer: Buffer,
  fileType = MIME_PDF,
) {
  const saved = await fileStorage.save({
    fileName: "cv.pdf",
    buffer,
    mimeType: fileType,
  });
  await prisma.resumeFile.create({
    data: {
      applicationId: appId,
      fileName: "cv.pdf",
      storageKey: saved.key,
      fileType,
      fileSize: buffer.length,
      uploadedById: userId,
      parseStatus: "PENDING",
    },
  });
  return saved.key;
}

const parsePdfText = (lines: string[]) =>
  makePdf(["NGUYEN VAN A", "Email: a@test.dev", "Phone: 0912 345 678", ...lines]);

describe("Resume parsing service", () => {
  beforeAll(async () => {
    await resetDb();
  });

  afterEach(async () => {
    await resetDb();
    vi.restoreAllMocks();
  });

  it("PDF parse OK: SUCCESS, app -> PARSED, email/phone tu dong dien", async () => {
    const recruiter = await createUser("p1@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    await attachResume(app.id, recruiter.id, parsePdfText([]));

    const result = await parseResume(app.id, authCtx(recruiter));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([]);
    expect(result.charCount).toBeGreaterThan(0);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { candidate: true, resumeFile: true },
    });
    expect(saved!.status).toBe("PARSED");
    expect(saved!.resumeFile!.parseStatus).toBe("SUCCESS");
    expect(saved!.candidate.email).toBe("a@test.dev");
    expect(saved!.candidate.phone).toBe("0912345678");
    expect(saved!.candidate.fullName).toBe("NGUYEN VAN A");
  });

  it("DOCX parse OK", async () => {
    const recruiter = await createUser("p2@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    const docx = await makeDocx("NGUYEN VAN B\nEmail: b@test.dev\nPhone: 093 456 7890");
    await attachResume(app.id, recruiter.id, docx, MIME_DOCX);

    const result = await parseResume(app.id, authCtx(recruiter));
    expect(result.ok).toBe(true);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { candidate: true, resumeFile: true },
    });
    expect(saved!.status).toBe("PARSED");
    expect(saved!.resumeFile!.parseStatus).toBe("SUCCESS");
    expect(saved!.candidate.email).toBe("b@test.dev");
    expect(saved!.candidate.phone).toBe("0934567890");
  });

  it("PDF khong co lop text -> PARSE_EMPTY + FAILED + app giu UPLOADED", async () => {
    const recruiter = await createUser("p3@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    await attachResume(app.id, recruiter.id, makeEmptyPdf());

    const result = await parseResume(app.id, authCtx(recruiter));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("PARSE_EMPTY");

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { resumeFile: true },
    });
    expect(saved!.status).toBe("UPLOADED");
    expect(saved!.resumeFile!.parseStatus).toBe("FAILED");
    expect(saved!.resumeFile!.parseError).toContain("lớp văn bản");
  });

  it("retry: FAILED -> SUCCESS sau khi thay file moi", async () => {
    const recruiter = await createUser("p4@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    const key = await attachResume(app.id, recruiter.id, makeEmptyPdf());

    const first = await parseResume(app.id, authCtx(recruiter));
    expect(first.ok).toBe(false);

    // Ghi de file moi truc tiep vao storage (key giu nguyen)
    fs.writeFileSync(path.join(process.env.STORAGE_DIR!, key), parsePdfText([]));

    const second = await parseResume(app.id, authCtx(recruiter));
    expect(second.ok).toBe(true);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { resumeFile: true, candidate: true },
    });
    expect(saved!.resumeFile!.parseStatus).toBe("SUCCESS");
    expect(saved!.status).toBe("PARSED");
    expect(saved!.candidate.email).toBe("a@test.dev");
  });

  it("khong ghi de field HR da nhap (precedence P1.3)", async () => {
    const recruiter = await createUser("p5@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "FE Engineer");
    const candidate = await prisma.candidate.create({
      data: {
        fullName: "Tran Van HR",
        email: "hr-set@test.dev",
        phone: "0999999999",
        location: "Da Nang",
      },
    });
    const app = await createApplication(job.id, candidate.id, "UPLOADED");
    await attachResume(app.id, recruiter.id, parsePdfText([]));

    const result = await parseResume(app.id, authCtx(recruiter));
    expect(result.ok).toBe(true);

    const saved = await prisma.candidate.findUnique({ where: { id: candidate.id } });
    expect(saved!.fullName).toBe("Tran Van HR");
    expect(saved!.email).toBe("hr-set@test.dev");
    expect(saved!.phone).toBe("0999999999");
    expect(saved!.location).toBe("Da Nang");
  });

  it("email trung candidate khac van duoc fill cho CV hien tai", async () => {
    const recruiter = await createUser("p6@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    // Cung mot nguoi co the nop nhieu CV; moi CV giu Candidate snapshot rieng.
    await prisma.candidate.create({
      data: { fullName: "Ung Vien Khac", email: "a@test.dev" },
    });
    await attachResume(app.id, recruiter.id, parsePdfText([]));

    const result = await parseResume(app.id, authCtx(recruiter));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).not.toContain("CANDIDATE_EMAIL_CONFLICT");

    const saved = await prisma.candidate.findUnique({ where: { id: app.candidateId } });
    expect(saved!.email).toBe("a@test.dev");
    expect(saved!.phone).toBe("0912345678");
    expect(await prisma.candidate.count({ where: { email: "a@test.dev" } })).toBe(2);
  });

  it("RBAC: recruiter khac khong parse duoc; ADMIN thi duoc", async () => {
    const owner = await createUser("p7@test.dev", "RECRUITER");
    const other = await createUser("p8@test.dev", "RECRUITER");
    const admin = await createUser("p9@test.dev", "ADMIN");
    const { app } = await setupApp(owner.id);
    await attachResume(app.id, owner.id, parsePdfText([]));

    await expect(parseResume(app.id, authCtx(other))).rejects.toThrow(
      "APP_NOT_FOUND_OR_FORBIDDEN",
    );
    const result = await parseResume(app.id, authCtx(admin));
    expect(result.ok).toBe(true);
  });

  it("HR-state (SHORTLISTED) khong cho parse lai -> PARSE_NOT_ALLOWED", async () => {
    const recruiter = await createUser("p10@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id, { status: "SHORTLISTED" });
    await attachResume(app.id, recruiter.id, parsePdfText([]));

    await expect(parseResume(app.id, authCtx(recruiter))).rejects.toThrow(
      "PARSE_NOT_ALLOWED",
    );
    await expect(
      parseResume(app.id, authCtx(recruiter), { force: true }),
    ).rejects.toThrow("PARSE_NOT_ALLOWED");
  });

  it("force re-parse SCREENED huy snapshot AI cu va dua ve PARSED", async () => {
    const recruiter = await createUser("force-parse@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id, { status: "SCREENED" });
    await attachResume(app.id, recruiter.id, parsePdfText([]));
    const evaluation = await prisma.aiEvaluation.create({
      data: {
        applicationId: app.id,
        status: "SUCCESS",
        isCurrent: true,
        score: 80,
        recommendation: "STRONG_FIT",
      },
    });
    await prisma.application.update({
      where: { id: app.id },
      data: { currentScore: 80, currentRecommendation: "STRONG_FIT" },
    });

    const result = await parseResume(app.id, authCtx(recruiter), { force: true });
    expect(result.ok).toBe(true);

    const saved = await prisma.application.findUnique({ where: { id: app.id } });
    const oldEvaluation = await prisma.aiEvaluation.findUnique({
      where: { id: evaluation.id },
    });
    expect(saved?.status).toBe("PARSED");
    expect(saved?.currentScore).toBeNull();
    expect(saved?.currentRecommendation).toBe("UNKNOWN");
    expect(oldEvaluation?.isCurrent).toBe(false);
  });

  it("P2.1: transaction that bai -> PARSE_STORE_FAILED + ResumeFile FAILED", async () => {
    const recruiter = await createUser("p11@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    await attachResume(app.id, recruiter.id, parsePdfText([]));

    vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("boom"));

    const result = await parseResume(app.id, authCtx(recruiter));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("PARSE_STORE_FAILED");
    expect(result.message).toContain("Không thể lưu");

    const saved = await prisma.resumeFile.findFirst({ where: { applicationId: app.id } });
    expect(saved!.parseStatus).toBe("FAILED");
    expect(saved!.parseError).toContain("Không thể lưu");
  });

  it("parseResumeInternal (queue path) chay duoc khong can user scope", async () => {
    const recruiter = await createUser("p12@test.dev", "RECRUITER");
    const { app } = await setupApp(recruiter.id);
    await attachResume(app.id, recruiter.id, parsePdfText([]));

    const result = await parseResumeInternal(app.id);
    expect(result.ok).toBe(true);
  });
});
