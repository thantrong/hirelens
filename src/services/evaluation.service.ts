import { prisma } from "@/lib/prisma";
import { AiEvaluationResultSchema, type AiEvaluationResult } from "@/domain/types";

// ADR-004: Writer duy nhat cua Application.currentScore/currentRecommendation.
// Chi service nay ghi snapshot, luon trong 1 transaction voi AiEvaluation.
export async function recordSuccessfulEvaluation(
  applicationId: string,
  input: {
    result: AiEvaluationResult;
    model?: string;
    promptVersion?: string;
    schemaVersion?: string;
    inputHash?: string;
    rawResultJson?: unknown;
  },
) {
  const result = AiEvaluationResultSchema.parse(input.result); // Zod validate bat buoc

  return prisma.$transaction(async (tx) => {
    // xoa current cua cac ban cu
    await tx.aiEvaluation.updateMany({
      where: { applicationId, isCurrent: true },
      data: { isCurrent: false },
    });

    const evaluation = await tx.aiEvaluation.create({
      data: {
        applicationId,
        model: input.model ?? null,
        status: "SUCCESS",
        isCurrent: true,
        promptVersion: input.promptVersion ?? null,
        schemaVersion: input.schemaVersion ?? "resume-evaluation-v1",
        inputHash: input.inputHash ?? null,
        score: result.score,
        recommendation: result.recommendation,
        summary: result.summary,
        matchedSkills: JSON.parse(JSON.stringify(result.matchedSkills)),
        missingSkills: JSON.parse(JSON.stringify(result.missingSkills)),
        strengths: JSON.parse(JSON.stringify(result.strengths)),
        weaknesses: JSON.parse(JSON.stringify(result.weaknesses)),
        experienceLevel: result.experienceLevel ?? null,
        interviewQuestions: JSON.parse(JSON.stringify(result.interviewQuestions)),
        reasoning: result.reasoning,
        rawResultJson: input.rawResultJson
          ? JSON.parse(JSON.stringify(input.rawResultJson))
          : null,
      },
    });

    const current = await tx.application.findUnique({
      where: { id: applicationId },
      select: { status: true },
    });
    // Chi tu dong len SCREENED neu dang o giai doan system (khong ghi de quyet dinh HR).
    const autoScreened =
      current && (current.status === "UPLOADED" || current.status === "PARSED");

    await tx.application.update({
      where: { id: applicationId },
      data: {
        currentScore: result.score,
        currentRecommendation: result.recommendation,
        ...(autoScreened ? { status: "SCREENED" as const } : {}),
      },
    });

    return evaluation;
  });
}

export async function recordFailedEvaluation(
  applicationId: string,
  errorMessage: string,
  input: { model?: string; promptVersion?: string; schemaVersion?: string } = {},
) {
  return prisma.aiEvaluation.create({
    data: {
      applicationId,
      model: input.model ?? null,
      status: "FAILED",
      errorMessage,
      promptVersion: input.promptVersion ?? null,
      schemaVersion: input.schemaVersion ?? null,
    },
  });
}
