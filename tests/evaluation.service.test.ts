// P4: Integration test cho AI Evaluation service (workflow + RBAC + idempotency
// + failure atomicity + Candidate patch rules).
// Chay tren test DB rieng (hirelens_test) - global-setup da chay migration.
// Test DB khong co AI_API_KEY -> getAiProvider() tra FakeAiProvider mac dinh.
import {
  describe,
  it,
  expect,
  beforeAll,
  afterEach,
  beforeEach,
  vi,
} from "vitest";
import { prisma } from "@/lib/prisma";
import { runEvaluation } from "@/services/evaluation.service";
import { FakeAiProvider } from "@/infrastructure/ai/fake-ai.provider";
import type { CandidatePatchField } from "@/domain/ai-evaluation";
import { getAiProvider } from "@/infrastructure/ai";
import {
  resetDb,
  createUser,
  createJob,
  createApplication,
  authCtx,
} from "./helpers";

// Mock module factory de dieu khien provider theo tung test.
vi.mock("@/infrastructure/ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/ai")>();
  return { ...actual, getAiProvider: vi.fn() };
});

const mockedGetProvider = () => vi.mocked(getAiProvider);

// Artifact hop le: 2 blocks, evidence units se co id b-p1-0001 / b-p1-0002.
const ARTIFACT = {
  schemaVersion: "resume-parse-v1",
  parserVersion: "test-parser",
  rawText: "Python, SQL, Data Analysis\nData Science Intern at ABC Corp",
  displayText: "Python, SQL, Data Analysis\nData Science Intern at ABC Corp",
  blocks: [
    { id: "b0", page: 1, text: "Python, SQL, Data Analysis", regionId: "p1l" },
    {
      id: "b1",
      page: 1,
      text: "Data Science Intern at ABC Corp",
      regionId: "p1r",
    },
  ],
  regionOrderCandidates: [{ regionIds: ["p1l", "p1r"], confidence: 0.6 }],
  deterministicFields: [],
  warnings: [],
};

async function setupApp(
  ownerId: string,
  opts: { status?: string; candidateEmail?: string } = {},
) {
  const job = await createJob(ownerId, "Data Engineer");
  const candidate = await prisma.candidate.create({
    data: {
      fullName: "Ung Vien",
      email: opts.candidateEmail ?? null,
      phone: null,
      location: null,
    },
  });
  const app = await createApplication(
    job.id,
    candidate.id,
    opts.status ?? "PARSED",
  );
  return { job, candidate, app };
}

async function attachParsedResume(
  appId: string,
  userId: string,
  status = "PARSED",
) {
  await prisma.resumeFile.create({
    data: {
      applicationId: appId,
      fileName: "cv.pdf",
      storageKey: "test-key",
      fileType: "application/pdf",
      fileSize: 100,
      uploadedById: userId,
      parseStatus: "SUCCESS",
      parsedText: ARTIFACT.displayText,
      parseArtifact: ARTIFACT as never,
      parseWarnings: [],
    },
  });
  await prisma.application.update({
    where: { id: appId },
    data: { status: status as never },
  });
}

const patch = (
  field: CandidatePatchField,
  value: string,
  confidence = 0.95,
) => ({
  field,
  value,
  confidence,
  evidence: [{ sourceIds: ["b-p1-0001"], excerpt: "Python" }],
});

describe("AI Evaluation service", () => {
  beforeAll(async () => {
    await resetDb();
  });

  beforeEach(() => {
    mockedGetProvider().mockResolvedValue(new FakeAiProvider());
  });

  afterEach(async () => {
    await resetDb();
    vi.restoreAllMocks();
  });

  it("RBAC: owner duoc phep, recruiter khac bi chan", async () => {
    const owner = await createUser("e1@test.dev", "RECRUITER");
    const other = await createUser("e1b@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    const ok = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(ok.ok).toBe(true);

    await expect(
      runEvaluation(app.id, { user: authCtx(other) }),
    ).rejects.toThrow("APP_NOT_FOUND_OR_FORBIDDEN");
  });

  it("reject khi khong co resume file -> RESUME_NOT_FOUND", async () => {
    const owner = await createUser("e2@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);

    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("RESUME_NOT_FOUND");
  });

  it("reject khi resume parse chua SUCCESS -> PARSE_NOT_READY", async () => {
    const owner = await createUser("e3@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await prisma.resumeFile.create({
      data: {
        applicationId: app.id,
        fileName: "cv.pdf",
        storageKey: "test-key",
        fileType: "application/pdf",
        fileSize: 100,
        uploadedById: owner.id,
        parseStatus: "FAILED",
        parseError: "PARSE_EMPTY",
      },
    });

    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("PARSE_NOT_READY");
  });

  it("success: PENDING -> SUCCESS, app PARSED -> SCREENED, snapshot cap nhat", async () => {
    const owner = await createUser("e4@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    if (!r.ok || r.status !== "SUCCESS") throw new Error("expected success");
    expect(r.score).toBe(70); // FakeProvider: 6 criteria x 70 -> total 70
    expect(r.recommendation).toBe("POTENTIAL_FIT");

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
    });
    expect(saved!.status).toBe("SCREENED");
    expect(saved!.currentScore).toBe(70);
    expect(saved!.currentRecommendation).toBe("POTENTIAL_FIT");

    const ev = await prisma.aiEvaluation.findUnique({
      where: { id: r.evaluationId },
    });
    expect(ev!.status).toBe("SUCCESS");
    expect(ev!.isCurrent).toBe(true);
    expect(ev!.provider).toBe("fake");
    expect(ev!.criteria).toBeTruthy();
    expect(ev!.completedAt).toBeTruthy();
    expect(ev!.rawResultJson).toBeTruthy();
  });

  it("idempotency: SUCCESS cung inputHash (khong force) -> EXISTING, khong tao row moi", async () => {
    const owner = await createUser("e5@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    const r1 = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r1.ok && r1.status === "SUCCESS").toBe(true);
    const count1 = await prisma.aiEvaluation.count({
      where: { applicationId: app.id },
    });

    const r2 = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r2.ok && r2.status === "EXISTING").toBe(true);
    const count2 = await prisma.aiEvaluation.count({
      where: { applicationId: app.id },
    });
    expect(count2).toBe(count1);
  });

  it("phuc hoi evaluation PENDING bi bo lai boi worker da dung", async () => {
    const owner = await createUser("e5-stale@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    const first = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(first.ok && first.status === "SUCCESS").toBe(true);
    const completed = await prisma.aiEvaluation.findFirstOrThrow({
      where: { applicationId: app.id },
    });
    await prisma.aiEvaluation.update({
      where: { id: completed.id },
      data: { createdAt: new Date(Date.now() - 20 * 60_000) },
    });
    const orphan = await prisma.aiEvaluation.create({
      data: {
        applicationId: app.id,
        status: "PENDING",
        model: completed.model,
        provider: completed.provider,
        promptVersion: completed.promptVersion,
        schemaVersion: completed.schemaVersion,
        inputHash: completed.inputHash,
        createdAt: new Date(Date.now() - 10 * 60_000),
      },
    });

    const recovered = await runEvaluation(app.id, { user: authCtx(owner) });
    if (!recovered.ok) throw new Error(JSON.stringify(recovered));
    expect(recovered.ok && recovered.status === "SUCCESS").toBe(true);
    const stale = await prisma.aiEvaluation.findUniqueOrThrow({
      where: { id: orphan.id },
    });
    expect(stale.status).toBe("FAILED");
    expect(stale.errorMessage).toBe("EVALUATION_WORKER_INTERRUPTED");
  });

  it("idempotency: hai request dong thoi chi tao mot PENDING evaluation", async () => {
    const owner = await createUser("e5-concurrent@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    class SlowFakeProvider extends FakeAiProvider {
      override async understandResume(
        input: Parameters<FakeAiProvider["understandResume"]>[0],
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return super.understandResume(input);
      }
    }
    mockedGetProvider().mockResolvedValue(new SlowFakeProvider());

    const [first, second] = await Promise.all([
      runEvaluation(app.id, { user: authCtx(owner) }),
      runEvaluation(app.id, { user: authCtx(owner) }),
    ]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const statuses = [
      first.ok ? first.status : "FAILED",
      second.ok ? second.status : "FAILED",
    ].sort();
    expect(statuses).toEqual(["RUNNING", "SUCCESS"]);
    expect(
      await prisma.aiEvaluation.count({ where: { applicationId: app.id } }),
    ).toBe(1);
  });

  it("force rerun tao evaluation moi, current cu bi set false", async () => {
    const owner = await createUser("e6@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    const r1 = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r1.ok && r1.status === "SUCCESS").toBe(true);
    const r2 = await runEvaluation(app.id, {
      user: authCtx(owner),
      force: true,
    });
    expect(r2.ok && r2.status === "SUCCESS").toBe(true);

    const evs = await prisma.aiEvaluation.findMany({
      where: { applicationId: app.id },
      orderBy: { createdAt: "asc" },
    });
    expect(evs.length).toBe(2);
    expect(evs[0].isCurrent).toBe(false);
    expect(evs[1].isCurrent).toBe(true);
  });

  it("provider failure: evaluation FAILED (cung row), snapshot cu giu nguyen", async () => {
    const owner = await createUser("e7@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    const r1 = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r1.ok && r1.status === "SUCCESS").toBe(true);

    mockedGetProvider().mockResolvedValue(
      new FakeAiProvider({ failUnderstand: "AI_PROVIDER_TIMEOUT" }),
    );
    const r2 = await runEvaluation(app.id, {
      user: authCtx(owner),
      force: true,
    });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toBe("AI_PROVIDER_TIMEOUT");

    const evs = await prisma.aiEvaluation.findMany({
      where: { applicationId: app.id },
      orderBy: { createdAt: "asc" },
    });
    expect(evs.length).toBe(2);
    expect(evs[1].status).toBe("FAILED");
    expect(evs[1].isCurrent).toBe(false);
    expect(evs[1].errorMessage).toBe("AI_PROVIDER_TIMEOUT");
    // snapshot tu lan success dau tien duoc giu
    const saved = await prisma.application.findUnique({
      where: { id: app.id },
    });
    expect(saved!.currentScore).toBe(70);
    expect(saved!.currentRecommendation).toBe("POTENTIAL_FIT");
    expect(evs[0].isCurrent).toBe(true);
  });

  it("evidence invalid -> FAILED (AI_EVIDENCE_INVALID)", async () => {
    const owner = await createUser("e8@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    mockedGetProvider().mockResolvedValue(
      new FakeAiProvider({ invalidEvidence: true }),
    );
    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("AI_EVIDENCE_INVALID");

    const ev = await prisma.aiEvaluation.findFirst({
      where: { applicationId: app.id },
    });
    expect(ev!.status).toBe("FAILED");
    expect(ev!.errorMessage).toBe("AI_EVIDENCE_INVALID");
  });

  it("HR status khong bi ghi de khi re-evaluate", async () => {
    const owner = await createUser("e9@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id, { status: "SHORTLISTED" });
    await attachParsedResume(app.id, owner.id, "SHORTLISTED");

    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok && r.status === "SUCCESS").toBe(true);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
    });
    expect(saved!.status).toBe("SHORTLISTED");
    expect(saved!.currentScore).toBe(70);
  });

  it("stale candidate field khong bi ghi de -> REJECTED_STALE", async () => {
    const owner = await createUser("e10@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id, {
      candidateEmail: "existing@test.dev",
    });
    await attachParsedResume(app.id, owner.id);

    mockedGetProvider().mockResolvedValue(
      new FakeAiProvider({
        understanding: { candidatePatches: [patch("email", "new@test.dev")] },
      }),
    );
    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok && r.status === "SUCCESS").toBe(true);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { candidate: true },
    });
    expect(saved!.candidate.email).toBe("existing@test.dev");

    const ev = await prisma.aiEvaluation.findFirst({
      where: { applicationId: app.id },
    });
    const patches = ev!.candidatePatches as Array<{
      field: string;
      status: string;
    }>;
    expect(patches[0].status).toBe("REJECTED_STALE");
  });

  it("email trung candidate khac van auto-apply vao snapshot hien tai", async () => {
    const owner = await createUser("e11@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);
    await prisma.candidate.create({
      data: { fullName: "Other", email: "taken@test.dev" },
    });

    mockedGetProvider().mockResolvedValue(
      new FakeAiProvider({
        understanding: { candidatePatches: [patch("email", "taken@test.dev")] },
      }),
    );
    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok && r.status === "SUCCESS").toBe(true);

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { candidate: true },
    });
    expect(saved!.candidate.email).toBe("taken@test.dev");
    expect(
      await prisma.candidate.count({ where: { email: "taken@test.dev" } }),
    ).toBe(2);

    const ev = await prisma.aiEvaluation.findFirst({
      where: { applicationId: app.id },
    });
    const patches = ev!.candidatePatches as Array<{
      field: string;
      status: string;
    }>;
    expect(patches[0].status).toBe("APPLIED");
  });

  it("location -> NEEDS_REVIEW, phone -> APPLIED (field con trong)", async () => {
    const owner = await createUser("e12@test.dev", "RECRUITER");
    const { app } = await setupApp(owner.id);
    await attachParsedResume(app.id, owner.id);

    mockedGetProvider().mockResolvedValue(
      new FakeAiProvider({
        understanding: {
          candidatePatches: [
            patch("location", "Hanoi"),
            patch("phone", "0912345678"),
          ],
        },
      }),
    );
    const r = await runEvaluation(app.id, { user: authCtx(owner) });
    expect(r.ok && r.status === "SUCCESS").toBe(true);

    const ev = await prisma.aiEvaluation.findFirst({
      where: { applicationId: app.id },
    });
    const patches = ev!.candidatePatches as Array<{
      field: string;
      status: string;
    }>;
    const loc = patches.find((p) => p.field === "location")!;
    const phone = patches.find((p) => p.field === "phone")!;
    expect(loc.status).toBe("NEEDS_REVIEW");
    expect(phone.status).toBe("APPLIED");

    const saved = await prisma.application.findUnique({
      where: { id: app.id },
      include: { candidate: true },
    });
    expect(saved!.candidate.phone).toBe("0912345678");
    expect(saved!.candidate.location).toBeNull();
  });
});
