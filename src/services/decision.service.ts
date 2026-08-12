import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { HrDecisionTypeSchema } from "@/domain/enums";
import { canTransition } from "@/domain/transitions";
import type { AuthContext } from "@/services/job.service";

const DECISION_TO_STATUS = {
  SHORTLIST: "SHORTLISTED",
  INTERVIEW: "INTERVIEW",
  REJECT: "REJECTED",
  HOLD: "HOLD",
} as const;

export const CreateDecisionInputSchema = z.object({
  decision: HrDecisionTypeSchema,
  reason: z.string().optional(),
  aiEvaluationId: z.string().optional().nullable(),
  aiWasHelpful: z.boolean().optional(),
  aiAccuracyRating: z.number().int().min(1).max(5).optional(),
});
export type CreateDecisionInput = z.infer<typeof CreateDecisionInputSchema>;

// HR decision: ghi history (HrDecision) + cap nhat Application.status (Option A:
// current decision = HrDecision moi nhat theo createdAt DESC).
export async function createDecision(
  appId: string,
  user: AuthContext,
  input: CreateDecisionInput,
) {
  const data = CreateDecisionInputSchema.parse(input);
  const app = await prisma.application.findUnique({
    where: { id: appId },
    include: { job: true },
  });
  if (!app) throw new Error("APP_NOT_FOUND");
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) throw new Error("FORBIDDEN");

  const targetStatus = DECISION_TO_STATUS[data.decision];
  if (!canTransition(app.status, targetStatus, "hr")) {
    throw new Error("INVALID_TRANSITION");
  }

  return prisma.$transaction(async (tx) => {
    // P1.3: Neu aiEvaluationId duoc cung cap, phai thuoc CHINH Application nay.
    // Query bang ca hai dieu kien (id + applicationId) de chan tham chieu cheo.
    if (data.aiEvaluationId) {
      const owned = await tx.aiEvaluation.findFirst({
        where: { id: data.aiEvaluationId, applicationId: appId },
        select: { id: true },
      });
      if (!owned) throw new Error("EVALUATION_NOT_FOR_APPLICATION");
    }

    await tx.application.update({
      where: { id: appId },
      data: { status: targetStatus },
    });
    return tx.hrDecision.create({
      data: {
        applicationId: appId,
        aiEvaluationId: data.aiEvaluationId ?? null,
        decision: data.decision,
        reason: data.reason ?? null,
        aiWasHelpful: data.aiWasHelpful ?? null,
        aiAccuracyRating: data.aiAccuracyRating ?? null,
        decidedById: user.id,
      },
    });
  });
}
