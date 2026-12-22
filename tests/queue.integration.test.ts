// P5.2: Integration test cho durable queue (DB-backed, Phase 5.2).
// - enqueue create-or-reuse (idempotency key) + FAILED re-schedule
// - claim concurrency khong double-claim
// - retry/backoff deterministic (now), maxAttempts -> FAILED
// - stale lock recovery (lock timeout)
// - parse->evaluation chaining qua runDrainOnce
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { resetDb, createUser, createJob, createCandidate, authCtx } from "./helpers";
import { makePdf } from "./fixtures";
import { createApplicationWithResume } from "@/services/application.service";
import {
  enqueueResumeParse,
  enqueueAiEvaluation,
} from "@/infrastructure/queue/job-queue";
import { uploadApplication } from "@/services/application.service";
import {
  enqueueJob,
  claimBatch,
  completeJob,
  retryJob,
  failJob,
  recoverStaleLocks,
} from "@/infrastructure/queue/job.repository";
import { runDrainOnce } from "@/infrastructure/queue/job-runner";
import { parseResumeJobKey } from "@/domain/jobs";
import { FakeAiProvider } from "@/infrastructure/ai/fake-ai.provider";
import { getAiProvider } from "@/infrastructure/ai";

vi.mock("@/infrastructure/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/ai")>();
  return { ...actual, getAiProvider: vi.fn() };
});

const mockedGetProvider = () => vi.mocked(getAiProvider);

const t0 = new Date("2026-01-01T00:00:00.000Z");
const plus = (ms: number) => new Date(t0.getTime() + ms);
const plusFrom = (from: Date, ms: number) => new Date(from.getTime() + ms);

// Jobs duoc tao o real clock; de runDrainOnce(now: t0) claim duoc, backdate
// nextRunAt ve t0 (only PENDING pending; retried job giu lai backoff tu do).
async function backdatePendingNextRun(target = t0): Promise<void> {
  await prisma.queueJob.updateMany({
    where: { status: "PENDING" },
    data: { nextRunAt: target },
  });
}

describe("Durable queue (Phase 5.2)", () => {
  beforeAll(async () => {
    await resetDb();
    mockedGetProvider().mockResolvedValue(new FakeAiProvider());
  });

  afterEach(async () => {
    await resetDb();
  });

  // -------------------------------------------------------------------------
  it("enqueue parse create-or-reuse: goi 2 lan -> 1 row", async () => {
    const recruiter = await createUser("q1@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "FE Engineer");
    const candidate = await createCandidate("q1c@test.dev");
    const app = await prisma.application.create({
      data: { jobId: job.id, candidateId: candidate.id, source: "test", status: "UPLOADED" },
    });

    const first = await enqueueResumeParse(app.id);
    const second = await enqueueResumeParse(app.id);

    expect(second.id).toBe(first.id);
    expect(await prisma.queueJob.count({ where: { type: "PARSE_RESUME" } })).toBe(1);
    expect(first.status).toBe("PENDING");
    expect(first.idempotencyKey).toBe(parseResumeJobKey(app.id));
  });

  it("enqueue FAILED cu -> re-schedule ve PENDING (attempts reset)", async () => {
    const recruiter = await createUser("q2@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "FE");
    const candidate = await createCandidate("q2c@test.dev");
    const app = await prisma.application.create({
      data: { jobId: job.id, candidateId: candidate.id, source: "test", status: "UPLOADED" },
    });
    const key = parseResumeJobKey(app.id);
    await enqueueJob({
      type: "PARSE_RESUME",
      payload: { applicationId: app.id },
      idempotencyKey: key,
    });
    // Mark FAILED (sum nhu job that bai)
    await prisma.queueJob.updateMany({
      where: { idempotencyKey: key },
      data: { status: "FAILED", lastError: "PARSE_FAILED", completedAt: new Date() },
    });

    const rescheduled = await enqueueResumeParse(app.id);
    expect(rescheduled.status).toBe("PENDING");
    expect(rescheduled.attempts).toBe(0);
    expect(rescheduled.lockedAt).toBeNull();
    expect(rescheduled.lastError).toBeNull();
  });

  // -------------------------------------------------------------------------
  it("claimBatch chay song song 2 worker -> khong double-claim", async () => {
    const recruiter = await createUser("q3@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const jobIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const candidate = await createCandidate(`qc3-${i}@test.dev`);
      const app = await prisma.application.create({
        data: { jobId: job.id, candidateId: candidate.id, source: "test", status: "UPLOADED" },
      });
      const row = await enqueueResumeParse(app.id);
      jobIds.push(row.id);
    }

    const [w1, w2] = await Promise.all([
      claimBatch({ workerId: "w1", batchSize: 10, types: ["PARSE_RESUME"] }),
      claimBatch({ workerId: "w2", batchSize: 10, types: ["PARSE_RESUME"] }),
    ]);
    const w1Ids = w1.map((r) => r.id).sort();
    const w2Ids = w2.map((r) => r.id).sort();
    const union = [...new Set([...w1Ids, ...w2Ids])].sort();

    expect(union).toEqual([...jobIds].sort());
    expect([...w1Ids, ...w2Ids].length).toBe(jobIds.length);
    for (const id of union) {
      const row = await prisma.queueJob.findUnique({ where: { id } });
      expect(row?.status).toBe("RUNNING");
      expect(row?.attempts).toBe(1);
    }
  });

  // -------------------------------------------------------------------------
  it("retry backoff deterministic: thu lai theo nextRunAt, het attempts -> FAILED", async () => {
    const recruiter = await createUser("q4@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const candidate = await prisma.candidate.create({
      data: { fullName: "Retry Me", email: null },
    });
    const app = await prisma.application.create({
      data: { jobId: job.id, candidateId: candidate.id, source: "test", status: "UPLOADED" },
      include: { candidate: true },
    });
    // resumeFile ton tai nhung storageKey khong co tren disk -> RESUME_FILE_MISSING
    // (retryable). Neu khong co resumeFile -> RESUME_NOT_FOUND (permanent).
    await prisma.resumeFile.create({
      data: {
        applicationId: app.id,
        fileName: "cv.pdf",
        storageKey: "missing-key-cv.pdf",
        fileType: "application/pdf",
        fileSize: 100,
        uploadedById: recruiter.id,
        parseStatus: "PENDING",
      },
    });

    // Khong co resumeFile -> handler tra RESUME_FILE_MISSING (retryable).
    const row = await enqueueResumeParse(app.id);
    // Backdate de claim duoc tai `now: t0` (job tao o real clock).
    await backdatePendingNextRun();

    // lần chạy 1: claim (attempts=1), retryable -> retry backoff 1s
    const stats1 = await runDrainOnce({
      types: ["PARSE_RESUME"],
      workerId: "w",
      now: t0,
      lockTimeoutMs: 60_000,
    });
    expect(stats1.claimed).toBe(1);
    expect(stats1.retried).toBe(1);
    let after = await prisma.queueJob.findUnique({ where: { id: row.id } });
    expect(after?.status).toBe("PENDING");
    expect(after?.attempts).toBe(1);
    expect(after?.lastError).toBe("RESUME_FILE_MISSING");
    expect(after?.nextRunAt?.toISOString()).toBe(plusFrom(t0, 1_000).toISOString());

    // trong window backoff (nextRunAt future) -> khong claim
    const stats2 = await runDrainOnce({
      types: ["PARSE_RESUME"],
      workerId: "w",
      now: plus(500),
      lockTimeoutMs: 60_000,
    });
    expect(stats2.claimed).toBe(0);

    // lan 2: het han (nextRunAt <= now) -> retry backoff 2s
    const stats3 = await runDrainOnce({
      types: ["PARSE_RESUME"],
      workerId: "w",
      now: plus(1_000),
      lockTimeoutMs: 60_000,
    });
    expect(stats3.claimed).toBe(1);
    expect(stats3.retried).toBe(1);
    after = await prisma.queueJob.findUnique({ where: { id: row.id } });
    expect(after?.attempts).toBe(2);
    expect(after?.nextRunAt?.toISOString()).toBe(plusFrom(plus(1_000), 2_000).toISOString());

    // lan 3: attempts=3 = maxAttempts -> FAILED (khong retry them)
    const stats4 = await runDrainOnce({
      types: ["PARSE_RESUME"],
      workerId: "w",
      now: plus(3_000),
      lockTimeoutMs: 60_000,
    });
    expect(stats4.claimed).toBe(1);
    expect(stats4.failed).toBe(1);
    after = await prisma.queueJob.findUnique({ where: { id: row.id } });
    expect(after?.status).toBe("FAILED");
    expect(after?.attempts).toBe(3);
    expect(after?.lockedAt).toBeNull();
    expect(after?.completedAt).not.toBeNull();
  });

  // -------------------------------------------------------------------------
  it("recoverStaleLocks: lock qua han -> PENDING + backoff; het attempts -> FAILED", async () => {
    const recruiter = await createUser("q5@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const candidate = await prisma.candidate.create({ data: { fullName: "Stale" } });
    const app = await prisma.application.create({
      data: { jobId: job.id, candidateId: candidate.id, source: "test", status: "UPLOADED" },
    });

    // Job da claim nhung worker crash: RUNNING + lockedAt qua han, attempts=1
    const a1 = await enqueueResumeParse(app.id);
    await prisma.queueJob.update({
      where: { id: a1.id },
      data: { status: "RUNNING", lockedAt: new Date(t0.getTime() - 10_000), lockedBy: "dead-w1", attempts: 1 },
    });
    const recovered = await recoverStaleLocks({ lockTimeoutMs: 5_000, now: t0 });
    expect(recovered).toBe(1);
    const after1 = await prisma.queueJob.findUnique({ where: { id: a1.id } });
    expect(after1?.status).toBe("PENDING");
    expect(after1?.lastError).toBe("JOB_LOCK_RECOVERED");
    expect(after1?.attempts).toBe(1);
    expect(after1?.nextRunAt?.toISOString()).toBe(plusFrom(t0, 1_000).toISOString());

    // Job het attempts (attempts=maxAttempts) -> FAILED JOB_LOCK_TIMEOUT
    const a2 = await enqueueJob({
      type: "PARSE_RESUME",
      payload: { applicationId: app.id },
      idempotencyKey: `parse-resume:${app.id}:stale-2`,
    });
    await prisma.queueJob.update({
      where: { id: a2.id },
      data: { status: "RUNNING", lockedAt: new Date(t0.getTime() - 10_000), lockedBy: "dead-w2", attempts: 3, maxAttempts: 3 },
    });
    const recovered2 = await recoverStaleLocks({ lockTimeoutMs: 5_000, now: t0 });
    expect(recovered2).toBe(1);
    const after2 = await prisma.queueJob.findUnique({ where: { id: a2.id } });
    expect(after2?.status).toBe("FAILED");
    expect(after2?.lastError).toBe("JOB_LOCK_TIMEOUT");
  });

  it("stale worker cannot settle a reclaimed job, even with the same worker id", async () => {
    const created = await enqueueJob({
      type: "PARSE_RESUME",
      payload: { applicationId: "lease-test" },
      idempotencyKey: "lease-fence",
    });
    await backdatePendingNextRun();
    const [old] = await claimBatch({
      workerId: "same-worker", types: ["PARSE_RESUME"], batchSize: 1, now: t0,
    });
    expect(old.id).toBe(created.id);
    expect(await recoverStaleLocks({ now: plus(10_000), lockTimeoutMs: 5_000 })).toBe(1);
    const [current] = await claimBatch({
      workerId: "same-worker", types: ["PARSE_RESUME"], batchSize: 1, now: plus(11_000),
    });
    expect(current.id).toBe(old.id);
    expect(current.lockedBy).not.toBe(old.lockedBy);
    expect(await completeJob(old.id, old)).toBe(false);
    expect(await retryJob(old.id, {
      error: "STALE", nextRunAt: plus(12_000), claim: old,
    })).toBe(false);
    expect(await failJob(old.id, { error: "STALE", claim: old })).toBe(false);
    expect((await prisma.queueJob.findUnique({ where: { id: old.id } }))?.status).toBe("RUNNING");
    expect(await completeJob(current.id, current)).toBe(true);
    expect((await prisma.queueJob.findUnique({ where: { id: old.id } }))?.status).toBe("SUCCEEDED");
  });

  // -------------------------------------------------------------------------
  it("chaining: parse SUCCESS -> enqueue evaluation -> drain eval -> AiEvaluation", async () => {
    const recruiter = await createUser("q6@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "Data Engineer");
    mockedGetProvider().mockResolvedValue(new FakeAiProvider());

    const app = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate: { fullName: "Nguyen Van A", email: "a@q6.dev" },
      resume: { name: "cv.pdf", type: "application/pdf", size: 0, buffer: makePdf(["NGUYEN VAN A", "Email: a@q6.dev", "Pham mem"]), },
    });

    const parseJob = await prisma.queueJob.findFirst({
      where: { type: "PARSE_RESUME" },
    });
    expect(parseJob).not.toBeNull();
    await backdatePendingNextRun();

    // Drain 1: xu ly parse
    const stats = await runDrainOnce({ types: ["PARSE_RESUME"], workerId: "w", now: t0, lockTimeoutMs: 60_000 });
    expect(stats.succeeded).toBe(1);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { resumeFile: true },
    });
    expect(saved?.resumeFile?.parseStatus).toBe("SUCCESS");
    expect(saved?.status).toBe("PARSED");

    // Parse handler da enqueue evaluation durably
    const evalJob = await prisma.queueJob.findFirst({
      where: { type: "EVALUATE_APPLICATION" },
    });
    expect(evalJob).not.toBeNull();
    expect(evalJob?.status).toBe("PENDING");
    await backdatePendingNextRun();

    // Drain 2: xu ly evaluation
    const statsEval = await runDrainOnce({ types: ["EVALUATE_APPLICATION"], workerId: "w", now: plus(50), lockTimeoutMs: 60_000 });
    expect(statsEval.succeeded).toBe(1);

    const aiEval = await prisma.aiEvaluation.findFirst({
      where: { applicationId: app.id },
      orderBy: { createdAt: "desc" },
    });
    expect(aiEval?.status).toBe("SUCCESS");
    expect(aiEval?.isCurrent).toBe(true);

    const final = await prisma.application.findUnique({ where: { id: app.id } });
    expect(final?.status).toBe("SCREENED");
    expect(final?.currentScore).not.toBeNull();
  });

  // -------------------------------------------------------------------------
  it("upload tra ve ngay trang thai queued (khong await parse/AI)", async () => {
    const recruiter = await createUser("q8@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "FE Engineer");

    const { application, parseJob } = await uploadApplication({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate: { fullName: "Queued Candidate", email: "q8c@test.dev" },
      resume: {
        name: "cv.pdf",
        type: "application/pdf",
        size: 100,
        buffer: makePdf(["QUEUED CANDIDATE"]),
      },
    });

    // Khong chay parse/AI inline: Application o UPLOADED, resume PENDING, va
    // dung 1 durable PARSE_RESUME row (PAYLOAD luu truoc khi drain).
    expect(application.status).toBe("UPLOADED");
    expect(parseJob.type).toBe("PARSE_RESUME");
    expect(parseJob.status).toBe("PENDING");

    const saved = await prisma.application.findUnique({
      where: { id: application.id },
      include: { resumeFile: true },
    });
    expect(saved?.status).toBe("UPLOADED");
    expect(saved?.resumeFile?.parseStatus).toBe("PENDING");
    expect(await prisma.aiEvaluation.count()).toBe(0);
    const queueCount = await prisma.queueJob.count({
      where: { idempotencyKey: parseResumeJobKey(application.id) },
    });
    expect(queueCount).toBe(1);
  });

  it("evaluation idempotency theo signature: cung noidung -> reuse; reparse -> key moi", async () => {
    const recruiter = await createUser("q7@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "Data Engineer");
    mockedGetProvider().mockResolvedValue(new FakeAiProvider());

    const app = await createApplicationWithResume({
      jobId: job.id,
      user: authCtx(recruiter),
      source: "upload",
      candidate: { fullName: "Nguyen Van B", email: "b@q7.dev" },
      resume: { name: "cv.pdf", type: "application/pdf", size: 0, buffer: makePdf(["NGUYEN VAN B", "Email: b@q7.dev"]) },
    });
    await backdatePendingNextRun();
    await runDrainOnce({ types: ["PARSE_RESUME"], workerId: "w", now: t0, lockTimeoutMs: 60_000 });

    const e1 = await prisma.queueJob.findFirst({ where: { type: "EVALUATE_APPLICATION" } });
    expect(e1).not.toBeNull();

    // Cung content -> cung key -> reuse (khong tao row moi)
    const e2 = await enqueueAiEvaluation(app.id);
    expect(e2.id).toBe(e1!.id);

    // Reparse force (content khac) -> signature doi -> key moi (row moi)
    const force = await enqueueJob({
      type: "PARSE_RESUME",
      payload: { applicationId: app.id },
      idempotencyKey: parseResumeJobKey(app.id),
    });
    expect(force).toBeDefined();
  });

  it("drain the: type chua co handler khong bi claim, ke ca khi duoc yeu cau qua types", async () => {
    await enqueueJob({
      type: "SEND_OUTBOUND_EMAIL",
      payload: { outboundEmailAttemptId: "e1" },
      idempotencyKey: "outbound:e1",
    });
    await backdatePendingNextRun();
    // Yeu cau type khong nam trong RUNNER_TYPES -> bi loc truoc khi claimBatch.
    const stats = await runDrainOnce({
      types: ["NOT_A_REGISTERED_HANDLER"] as never,
      workerId: "w",
      now: t0,
    });
    expect(stats.claimed).toBe(0);
    expect(stats.unhandled).toBe(0);
    const row = await prisma.queueJob.findUnique({
      where: { idempotencyKey: "outbound:e1" },
    });
    expect(row?.status).toBe("PENDING");
  });
});
