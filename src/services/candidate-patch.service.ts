import { Prisma } from "@/generated/prisma/client";
import {
  CandidatePatchDecisionSchema,
  validateCandidateFieldValue,
  type CandidatePatchDecision,
  type CandidatePatchStatus,
} from "@/domain/ai-evaluation";
import { prisma } from "@/lib/prisma";
import type { AuthContext } from "@/services/job.service";

export type ReviewCandidatePatchOutcome =
  | { ok: true; status: CandidatePatchStatus }
  | { ok: false; error: string; message: string; status: CandidatePatchStatus };

export async function reviewCandidatePatch(input: {
  applicationId: string;
  evaluationId: string;
  patchId: number;
  action: "apply" | "reject";
  user: AuthContext;
}): Promise<ReviewCandidatePatchOutcome> {
  return prisma.$transaction(async (tx) => {
    const application = await tx.application.findUnique({
      where: { id: input.applicationId },
      select: {
        candidateId: true,
        job: { select: { createdById: true } },
      },
    });
    if (!application) throw new Error("APP_NOT_FOUND");
    if (
      input.user.role !== "ADMIN" &&
      application.job.createdById !== input.user.id
    ) {
      throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
    }

    const evaluation = await tx.aiEvaluation.findUnique({
      where: { id: input.evaluationId },
      select: {
        applicationId: true,
        status: true,
        isCurrent: true,
        candidatePatches: true,
      },
    });
    if (!evaluation || evaluation.applicationId !== input.applicationId) {
      throw new Error("EVALUATION_NOT_FOUND");
    }
    if (evaluation.status !== "SUCCESS" || !evaluation.isCurrent) {
      throw new Error("EVALUATION_NOT_CURRENT");
    }

    const parsed = CandidatePatchDecisionSchema.array().safeParse(
      evaluation.candidatePatches ?? [],
    );
    if (!parsed.success) throw new Error("PATCH_DATA_INVALID");
    const patches = parsed.data;
    const patch = patches[input.patchId];
    if (!patch) throw new Error("PATCH_NOT_FOUND");
    if (patch.status !== "NEEDS_REVIEW")
      throw new Error("PATCH_NOT_REVIEWABLE");

    if (input.action === "reject") {
      return persistStatus(
        tx,
        input.evaluationId,
        patches,
        input.patchId,
        "REJECTED_BY_HR",
      );
    }

    if (!validateCandidateFieldValue(patch.field, patch.value)) {
      await persistStatus(
        tx,
        input.evaluationId,
        patches,
        input.patchId,
        "REJECTED_INVALID",
      );
      return {
        ok: false,
        error: "PATCH_INVALID",
        message: "Gợi ý không còn hợp lệ.",
        status: "REJECTED_INVALID",
      };
    }

    const candidate = await tx.candidate.findUnique({
      where: { id: application.candidateId },
    });
    if (!candidate) throw new Error("CANDIDATE_NOT_FOUND");
    if (candidate[patch.field]) {
      await persistStatus(
        tx,
        input.evaluationId,
        patches,
        input.patchId,
        "REJECTED_STALE",
      );
      return {
        ok: false,
        error: "PATCH_STALE",
        message: "Trường này đã có dữ liệu và không được ghi đè.",
        status: "REJECTED_STALE",
      };
    }

    const data = { [patch.field]: patch.value } as Prisma.CandidateUpdateInput;
    patches[input.patchId] = { ...patch, status: "APPLIED" };
    await tx.candidate.update({ where: { id: candidate.id }, data });
    await tx.aiEvaluation.update({
      where: { id: input.evaluationId },
      data: { candidatePatches: toJson(patches) },
    });
    return { ok: true, status: "APPLIED" };
  });
}

async function persistStatus(
  tx: Prisma.TransactionClient,
  evaluationId: string,
  patches: CandidatePatchDecision[],
  patchId: number,
  status: CandidatePatchStatus,
): Promise<{ ok: true; status: CandidatePatchStatus }> {
  patches[patchId] = { ...patches[patchId], status };
  await tx.aiEvaluation.update({
    where: { id: evaluationId },
    data: { candidatePatches: toJson(patches) },
  });
  return { ok: true, status };
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
