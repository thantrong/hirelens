// P2.4: Integration test cho Application service (RBAC + upload + rollback).
// Chay tren test DB rieng (hirelens_test) - global-setup da chay migration.
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createApplicationWithResume,
  listApplicationsForUser,
  ListApplicationsQuerySchema,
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
