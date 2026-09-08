-- AlterTable
ALTER TABLE "AiEvaluation" ADD COLUMN     "candidatePatches" JSONB,
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "criteria" JSONB,
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "resumeFacts" JSONB,
ADD COLUMN     "warnings" JSONB;
