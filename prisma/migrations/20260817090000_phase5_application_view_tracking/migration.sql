-- Nullable columns make this migration safe for existing applications: historical
-- rows remain unviewed until a recruiter explicitly opens their detail page.
ALTER TABLE "Application"
ADD COLUMN "firstViewedAt" TIMESTAMP(3),
ADD COLUMN "lastViewedAt" TIMESTAMP(3),
ADD COLUMN "firstViewedById" TEXT;

CREATE INDEX "Application_jobId_firstViewedAt_idx"
ON "Application"("jobId", "firstViewedAt");

CREATE INDEX "Application_firstViewedById_idx"
ON "Application"("firstViewedById");

ALTER TABLE "Application"
ADD CONSTRAINT "Application_firstViewedById_fkey"
FOREIGN KEY ("firstViewedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
