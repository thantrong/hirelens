// P2.4: Integration test cho Decision service (P1.3 - evaluation ownership).
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { createDecision } from "@/services/decision.service";
import { DECISION_TO_STATUS } from "@/domain/transitions";
import { resetDb, createUser, createJob, createCandidate, createApplication, createAiEvaluation, authCtx } from "./helpers";

describe("Decision service", () => {
  beforeAll(async () => {
    await resetDb();
  });

  afterEach(async () => {
    await resetDb();
  });

  it("P1.3: aiEvaluationId cua Application khac bi tu choi, status + history khong doi", async () => {
    const recruiter = await createUser("d1@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const candA = await createCandidate("da@test.dev");
    const candB = await createCandidate("db@test.dev");
    const appA = await createApplication(job.id, candA.id, "PARSED");
    const appB = await createApplication(job.id, candB.id, "PARSED");

    // Evaluation chi thuoc appA
    const evalA = await createAiEvaluation(appA.id, 90, "STRONG_FIT");

    await expect(
      createDecision(appB.id, authCtx(recruiter), {
        decision: "SHORTLIST",
        aiEvaluationId: evalA.id,
      }),
    ).rejects.toThrow("EVALUATION_NOT_FOR_APPLICATION");

    // status B khong doi, khong co HrDecision moi
    const appBAfter = await prisma.application.findUnique({ where: { id: appB.id } });
    expect(appBAfter!.status).toBe("PARSED");
    expect(await prisma.hrDecision.count({ where: { applicationId: appB.id } })).toBe(0);
  });

  it("P1.3: aiEvaluationId cung Application duoc chap nhan + ghi history", async () => {
    const recruiter = await createUser("d2@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("dc@test.dev");
    const app = await createApplication(job.id, cand.id, "PARSED");
    const evalA = await createAiEvaluation(app.id, 88, "STRONG_FIT");

    const decision = await createDecision(app.id, authCtx(recruiter), {
      decision: "SHORTLIST",
      aiEvaluationId: evalA.id,
      reason: "tot",
      aiWasHelpful: true,
    });

    const appAfter = await prisma.application.findUnique({ where: { id: app.id } });
    expect(appAfter!.status).toBe("SHORTLISTED");
    expect(decision.aiEvaluationId).toBe(evalA.id);
    const history = await prisma.hrDecision.findMany({ where: { applicationId: app.id } });
    expect(history).toHaveLength(1);
    expect(history[0].decidedById).toBe(recruiter.id);
  });

  it("khong aiEvaluationId van tao duoc decision (khong lien ket AI)", async () => {
    const recruiter = await createUser("d3@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("dd@test.dev");
    const app = await createApplication(job.id, cand.id, "SCREENED");

    const decision = await createDecision(app.id, authCtx(recruiter), {
      decision: "INTERVIEW",
    });
    expect(decision.aiEvaluationId).toBeNull();
    expect((await prisma.application.findUnique({ where: { id: app.id } }))!.status).toBe("INTERVIEW");
  });

  it("RBAC: recruiter khong the quyet dinh cho application cua nguoi khac", async () => {
    const owner = await createUser("owner@test.dev", "RECRUITER");
    const intruder = await createUser("intruder@test.dev", "RECRUITER");
    const job = await createJob(owner.id);
    const cand = await createCandidate("de@test.dev");
    const app = await createApplication(job.id, cand.id, "PARSED");

    await expect(
      createDecision(app.id, authCtx(intruder), { decision: "SHORTLIST" }),
    ).rejects.toThrow("FORBIDDEN");
  });
  it("P1.1: status va HrDecision moi nhat luon dong nhat (audit consistency)", async () => {
    const recruiter = await createUser("d5@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("df@test.dev");
    const app = await createApplication(job.id, cand.id, "PARSED");

    await createDecision(app.id, authCtx(recruiter), {
      decision: "INTERVIEW",
      reason: "kha tot",
    });

    const appAfter = await prisma.application.findUnique({ where: { id: app.id } });
    expect(appAfter!.status).toBe("INTERVIEW");

    const history = await prisma.hrDecision.findMany({
      where: { applicationId: app.id },
      orderBy: { createdAt: "desc" },
    });
    expect(history).toHaveLength(1);
    expect(history[0].decision).toBe("INTERVIEW");
    // Invariant: Application.status == DECISION_TO_STATUS[decision moi nhat]
    expect(appAfter!.status).toBe(DECISION_TO_STATUS[history[0].decision]);
  });

  it("P1.1: moi decision hop le deu ghi dung 1 HrDecision (khong path nao doi status ma khong co history)", async () => {
    const recruiter = await createUser("d6@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("dg@test.dev");
    const app = await createApplication(job.id, cand.id, "SCREENED");

    // Chuoi hop le: SCREENED -> SHORTLIST (SHORTLISTED) -> INTERVIEW
    for (const decision of ["SHORTLIST", "INTERVIEW"] as const) {
      await createDecision(app.id, authCtx(recruiter), { decision });
    }
    const appAfter = await prisma.application.findUnique({ where: { id: app.id } });
    expect(appAfter!.status).toBe("INTERVIEW");
    const history = await prisma.hrDecision.findMany({
      where: { applicationId: app.id },
      orderBy: { createdAt: "asc" },
    });
    expect(history).toHaveLength(2);
    expect(appAfter!.status).toBe(DECISION_TO_STATUS[history[history.length - 1].decision]);
  });
});
