import { beforeAll, afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { reviewCandidatePatch } from "@/services/candidate-patch.service";
import {
  authCtx,
  createApplication,
  createJob,
  createUser,
  resetDb,
} from "./helpers";

const evidence = [{ sourceIds: ["b-p1-0001"], excerpt: "Ho Chi Minh City" }];

async function setup(field: "location" | "email", value: string) {
  const owner = await createUser(`owner-${field}@test.dev`, "RECRUITER");
  const job = await createJob(owner.id);
  const candidate = await prisma.candidate.create({
    data: { fullName: "Ung Vien" },
  });
  const application = await createApplication(job.id, candidate.id, "SCREENED");
  const evaluation = await prisma.aiEvaluation.create({
    data: {
      applicationId: application.id,
      status: "SUCCESS",
      isCurrent: true,
      candidatePatches: [
        { field, value, confidence: 0.95, evidence, status: "NEEDS_REVIEW" },
      ],
    },
  });
  return { owner, candidate, application, evaluation };
}

describe("Candidate patch review", () => {
  beforeAll(resetDb);
  afterEach(resetDb);

  it("applies an eligible patch and updates its status atomically", async () => {
    const ctx = await setup("location", "Ho Chi Minh City");
    const result = await reviewCandidatePatch({
      applicationId: ctx.application.id,
      evaluationId: ctx.evaluation.id,
      patchId: 0,
      action: "apply",
      user: authCtx(ctx.owner),
    });
    expect(result).toEqual({ ok: true, status: "APPLIED" });

    const candidate = await prisma.candidate.findUnique({
      where: { id: ctx.candidate.id },
    });
    const evaluation = await prisma.aiEvaluation.findUnique({
      where: { id: ctx.evaluation.id },
    });
    expect(candidate?.location).toBe("Ho Chi Minh City");
    expect(
      (evaluation?.candidatePatches as Array<{ status: string }>)[0].status,
    ).toBe("APPLIED");
  });

  it("marks a patch stale instead of overwriting newer candidate data", async () => {
    const ctx = await setup("location", "Ho Chi Minh City");
    await prisma.candidate.update({
      where: { id: ctx.candidate.id },
      data: { location: "Da Nang" },
    });
    const result = await reviewCandidatePatch({
      applicationId: ctx.application.id,
      evaluationId: ctx.evaluation.id,
      patchId: 0,
      action: "apply",
      user: authCtx(ctx.owner),
    });
    expect(result).toMatchObject({ ok: false, status: "REJECTED_STALE" });
    const candidate = await prisma.candidate.findUnique({
      where: { id: ctx.candidate.id },
    });
    expect(candidate?.location).toBe("Da Nang");
  });

  it("allows the same email on separate CV snapshots", async () => {
    const ctx = await setup("email", "taken@test.dev");
    await prisma.candidate.create({
      data: { fullName: "Other", email: "taken@test.dev" },
    });
    const result = await reviewCandidatePatch({
      applicationId: ctx.application.id,
      evaluationId: ctx.evaluation.id,
      patchId: 0,
      action: "apply",
      user: authCtx(ctx.owner),
    });
    expect(result).toEqual({ ok: true, status: "APPLIED" });
    const candidate = await prisma.candidate.findUnique({
      where: { id: ctx.candidate.id },
    });
    expect(candidate?.email).toBe("taken@test.dev");
    expect(
      await prisma.candidate.count({ where: { email: "taken@test.dev" } }),
    ).toBe(2);
  });

  it("records an explicit HR rejection", async () => {
    const ctx = await setup("location", "Ho Chi Minh City");
    const result = await reviewCandidatePatch({
      applicationId: ctx.application.id,
      evaluationId: ctx.evaluation.id,
      patchId: 0,
      action: "reject",
      user: authCtx(ctx.owner),
    });
    expect(result).toEqual({ ok: true, status: "REJECTED_BY_HR" });
  });

  it("does not allow patches from a superseded evaluation", async () => {
    const ctx = await setup("location", "Ho Chi Minh City");
    await prisma.aiEvaluation.update({
      where: { id: ctx.evaluation.id },
      data: { isCurrent: false },
    });
    await expect(
      reviewCandidatePatch({
        applicationId: ctx.application.id,
        evaluationId: ctx.evaluation.id,
        patchId: 0,
        action: "apply",
        user: authCtx(ctx.owner),
      }),
    ).rejects.toThrow("EVALUATION_NOT_CURRENT");
  });
});
