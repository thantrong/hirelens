-- CreateEnum
CREATE TYPE "WorkType" AS ENUM ('AT_OFFICE', 'HYBRID', 'REMOTE');

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "applicationDeadline" TIMESTAMP(3),
ADD COLUMN     "benefits" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "requirements" TEXT,
ADD COLUMN     "responsibilities" TEXT,
ADD COLUMN     "salaryMax" INTEGER,
ADD COLUMN     "salaryMin" INTEGER,
ADD COLUMN     "workType" "WorkType" NOT NULL DEFAULT 'AT_OFFICE';
