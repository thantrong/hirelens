-- AlterTable
ALTER TABLE "ResumeFile" ADD COLUMN     "parseWarnings" JSONB,
ADD COLUMN     "structuredResume" JSONB;
