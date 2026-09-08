// P2.4: Integration test cho Application service (RBAC + upload + rollback).
// Chay tren test DB rieng (hirelens_test) - global-setup da chay migration.
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createApplicationWithResume,
  deleteApplicationForUser,
  getApplicationForUser,
  listApplicationsForUser,
  ListApplicationsQuerySchema,
  markApplicationViewedForUser,
} from "@/services/application.service";
import { createDecision } from "@/services/decision.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { resetDb, createUser, createJob, createCandidate, createApplication, validPdfResume, authCtx } from "./helpers";

describe("Application service", () => {
  beforeAll(async () => {
    await resetDb();
  });

  afterEach(async () => {
    await resetDb();
    vi.restoreAllMocks();
  });

  it("upload hop le tao Candidate + Application + ResumeFile dung quan he", async () => {
    const recruiter = await createUser("r1@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "FE Engineer");

    const app = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate: { fullName: "Nguyen Van A", email: "a@test.dev" },
      resume: validPdfResume(),
    });

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { candidate: true, resumeFile: true },
    });
    expect(saved).not.toBeNull();
    expect(saved!.candidate.email).toBe("a@test.dev");
    expect(saved!.resumeFile).not.toBeNull();
    expect(saved!.resumeFile!.parseStatus).toBe("PENDING");
    expect(saved!.status).toBe("UPLOADED");
  });

  it("moi CV tao Candidate snapshot rieng du email bi trung", async () => {
    const recruiter = await createUser("duplicate@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "Data Engineer");
    const candidate = { fullName: "Nguyen Van A", email: "same@test.dev" };

    const first = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate,
      resume: validPdfResume("cv-data.pdf"),
    });
    const second = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate,
      resume: validPdfResume("cv-ai.pdf"),
    });

    expect(first.candidateId).not.toBe(second.candidateId);
    expect(await prisma.candidate.count({ where: { email: candidate.email } })).toBe(2);
    expect(await prisma.application.count({ where: { jobId: job.id } })).toBe(2);
  });

  it("xoa Application thi xoa Candidate snapshot va file rieng", async () => {
    const recruiter = await createUser("delete@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "Data Engineer");
    const app = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate: { fullName: "Delete Me" },
      resume: validPdfResume("delete.pdf"),
    });
    const deleteSpy = vi.spyOn(fileStorage, "delete").mockResolvedValue();

    await deleteApplicationForUser(app.id, authCtx(recruiter));

    expect(await prisma.application.findUnique({ where: { id: app.id } })).toBeNull();
    expect(await prisma.candidate.findUnique({ where: { id: app.candidateId } })).toBeNull();
    expect(deleteSpy).toHaveBeenCalledOnce();
  });

  it("xoa Application khong xoa file nguon dang duoc Gmail attachment tham chieu", async () => {
    const recruiter = await createUser("shared-file@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "Data Engineer");
    const app = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "gmail",
      candidate: { fullName: "Shared File" },
      resume: validPdfResume("shared.pdf"),
    });
    const resume = await prisma.resumeFile.findUniqueOrThrow({
      where: { applicationId: app.id },
    });
    const inbound = await prisma.inboundEmail.create({
      data: {
        recruiterId: recruiter.id,
        mailboxAddress: "cv@example.com",
        providerMessageId: "shared-file-message",
        sender: "candidate@example.com",
        receivedAt: new Date(),
        matchStatus: "MATCHED",
        processingStatus: "COMPLETED",
        matchedJobId: job.id,
      },
    });
    await prisma.emailAttachment.create({
      data: {
        inboundEmailId: inbound.id,
        fileName: resume.fileName,
        mimeType: resume.fileType,
        fileSize: resume.fileSize,
        storageKey: resume.storageKey,
        status: "PROCESSED",
        applicationId: app.id,
      },
    });
    const deleteSpy = vi.spyOn(fileStorage, "delete").mockResolvedValue();

    await deleteApplicationForUser(app.id, authCtx(recruiter));

    expect(deleteSpy).not.toHaveBeenCalled();
    const attachment = await prisma.emailAttachment.findFirstOrThrow({
      where: { inboundEmailId: inbound.id },
    });
    expect(attachment.storageKey).toBe(resume.storageKey);
    expect(attachment.applicationId).toBeNull();
  });

  it("P1.4: thieu resume bi tu choi va khong tao DB record", async () => {
    const recruiter = await createUser("r2@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const before = await prisma.application.count();

    // file rong -> validate that bai truoc khi tao bat ky record nao
    await expect(
      createApplicationWithResume({
        jobId: job.id,
        user: authCtx(recruiter),
        source: "upload",
        candidate: { fullName: "No Resume" },
        resume: { name: "empty.pdf", type: "application/pdf", size: 0, buffer: Buffer.alloc(0) },
      }),
    ).rejects.toThrow("EMPTY_FILE");

    // file sai type -> tu choi, khong tao DB record
    await expect(
      createApplicationWithResume({
        jobId: job.id,
        user: authCtx(recruiter),
        source: "upload",
        candidate: { fullName: "Wrong Type" },
        resume: { name: "evil.exe", type: "application/x-msdownload", size: 10, buffer: Buffer.from("MZ") },
      }),
    ).rejects.toThrow("UNSUPPORTED_FILE_TYPE");

    const after = await prisma.application.count();
    expect(after).toBe(before);
  });

  it("P2.3: magic bytes khong khop thi tu choi (khong tin MIME client khai)", async () => {
    const recruiter = await createUser("r3@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const before = await prisma.application.count();

    // khai MIME la PDF nhung buffer la text thong thuong
    await expect(
      createApplicationWithResume({
        jobId: job.id,
        user: authCtx(recruiter),
        source: "upload",
        candidate: { fullName: "Fake" },
        resume: { name: "fake.pdf", type: "application/pdf", size: 100, buffer: Buffer.from("hello world this is not a pdf") },
      }),
    ).rejects.toThrow("FILE_TYPE_MISMATCH");
    expect(await prisma.application.count()).toBe(before);
  });

  it("rollback: DB transaction that bai thi xoa file disk da luu", async () => {
    const recruiter = await createUser("r4@test.dev", "RECRUITER");
    // job CLOSED -> transaction se throw JOB_CLOSED sau khi file da duoc luu
    const job = await createJob(recruiter.id, "Closed Job");
    await prisma.job.update({ where: { id: job.id }, data: { status: "CLOSED" } });

    const saveSpy = vi.spyOn(fileStorage, "save").mockResolvedValue({ key: "rollback-test.pdf" });
    const deleteSpy = vi.spyOn(fileStorage, "delete").mockResolvedValue();

    await expect(
      createApplicationWithResume({
        jobId: job.id,
        user: authCtx(recruiter),
        source: "upload",
        candidate: { fullName: "Rollback" },
        resume: validPdfResume("rollback.pdf"),
      }),
    ).rejects.toThrow("JOB_CLOSED");

    expect(saveSpy).toHaveBeenCalledOnce();
    expect(deleteSpy).toHaveBeenCalledWith("rollback-test.pdf");
  });

  it("RBAC: recruiter chi thay Application thuoc job minh tao; admin thay tat ca", async () => {
    const recruiterA = await createUser("a@test.dev", "RECRUITER");
    const recruiterB = await createUser("b@test.dev", "RECRUITER");
    const admin = await createUser("admin@test.dev", "ADMIN");

    const jobA = await createJob(recruiterA.id, "Job A");
    const jobB = await createJob(recruiterB.id, "Job B");
    const candA = await createCandidate("canda@test.dev");
    const candB = await createCandidate("candb@test.dev");
    const appA = await createApplication(jobA.id, candA.id, "UPLOADED");
    const appB = await createApplication(jobB.id, candB.id, "UPLOADED");

    const forA = await listApplicationsForUser(authCtx(recruiterA), ListApplicationsQuerySchema.parse({}));
    expect(forA.total).toBe(1);
    expect(forA.items[0].id).toBe(appA.id);

    const forB = await listApplicationsForUser(authCtx(recruiterB), ListApplicationsQuerySchema.parse({}));
    expect(forB.total).toBe(1);
    expect(forB.items[0].id).toBe(appB.id);

    const forAdmin = await listApplicationsForUser(authCtx(admin), ListApplicationsQuerySchema.parse({}));
    expect(forAdmin.total).toBe(2);
  });

  it("chi explicit detail view moi ghi nhan lan xem dau va lan xem gan nhat", async () => {
    const recruiter = await createUser("viewer@test.dev", "RECRUITER");
    const admin = await createUser("viewer-admin@test.dev", "ADMIN");
    const job = await createJob(recruiter.id);
    const candidate = await createCandidate("viewed-candidate@test.dev");
    const app = await createApplication(job.id, candidate.id, "UPLOADED");

    await getApplicationForUser(app.id, authCtx(recruiter));
    await listApplicationsForUser(
      authCtx(recruiter),
      ListApplicationsQuerySchema.parse({}),
    );
    const afterReads = await prisma.application.findUniqueOrThrow({
      where: { id: app.id },
    });
    expect(afterReads.firstViewedAt).toBeNull();
    expect(afterReads.lastViewedAt).toBeNull();

    const firstView = new Date("2026-08-17T01:00:00.000Z");
    const secondView = new Date("2026-08-17T02:00:00.000Z");
    await markApplicationViewedForUser(app.id, authCtx(recruiter), firstView);
    await markApplicationViewedForUser(app.id, authCtx(admin), secondView);

    const viewed = await prisma.application.findUniqueOrThrow({
      where: { id: app.id },
    });
    expect(viewed.firstViewedAt).toEqual(firstView);
    expect(viewed.firstViewedById).toBe(recruiter.id);
    expect(viewed.lastViewedAt).toEqual(secondView);
  });

  it("khong cho recruiter ngoai scope ghi nhan xem ho so", async () => {
    const owner = await createUser("view-owner@test.dev", "RECRUITER");
    const outsider = await createUser("view-outsider@test.dev", "RECRUITER");
    const job = await createJob(owner.id);
    const candidate = await createCandidate("private-view@test.dev");
    const app = await createApplication(job.id, candidate.id, "UPLOADED");

    await expect(
      markApplicationViewedForUser(app.id, authCtx(outsider)),
    ).rejects.toThrow("APP_NOT_FOUND_OR_FORBIDDEN");
    const unchanged = await prisma.application.findUniqueOrThrow({
      where: { id: app.id },
    });
    expect(unchanged.firstViewedAt).toBeNull();
    expect(unchanged.lastViewedAt).toBeNull();
  });

  it("P1.1: HR decision duy nhat qua createDecision - ghi HrDecision + status dong nhat; khong con path PATCH status rieng", async () => {
    const recruiter = await createUser("r5@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("r5cand@test.dev");
    const app = await createApplication(job.id, cand.id, "PARSED");

    // HR quyet dinh SHORTLIST -> ghi dung 1 HrDecision + status SHORTLISTED
    await createDecision(app.id, authCtx(recruiter), { decision: "SHORTLIST", reason: "ok" });
    const after = await prisma.application.findUnique({ where: { id: app.id } });
    expect(after!.status).toBe("SHORTLISTED");
    const history = await prisma.hrDecision.findMany({ where: { applicationId: app.id } });
    expect(history).toHaveLength(1);
    expect(history[0].decision).toBe("SHORTLIST");

    // Transition ve cung trang thai qua createDecision - bi chan (khong tao history trung)
    await expect(
      createDecision(app.id, authCtx(recruiter), { decision: "SHORTLIST" }),
    ).rejects.toThrow("INVALID_TRANSITION");
    expect(await prisma.hrDecision.count({ where: { applicationId: app.id } })).toBe(1);
  });
});
