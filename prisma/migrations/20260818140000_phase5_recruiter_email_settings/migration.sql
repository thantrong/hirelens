-- Per-recruiter, non-secret email identity settings.
CREATE TABLE "RecruiterEmailSettings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "senderEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecruiterEmailSettings_pkey" PRIMARY KEY ("id")
);

-- Versioned templates owned by an individual recruiter.
CREATE TABLE "RecruiterEmailTemplate" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "type" "EmailTemplateType" NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "subjectTemplate" TEXT NOT NULL,
    "bodyTemplate" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecruiterEmailTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RecruiterEmailSettings_userId_key"
ON "RecruiterEmailSettings"("userId");

CREATE UNIQUE INDEX "RecruiterEmailTemplate_ownerId_type_version_key"
ON "RecruiterEmailTemplate"("ownerId", "type", "version");

CREATE INDEX "RecruiterEmailTemplate_ownerId_type_active_version_idx"
ON "RecruiterEmailTemplate"("ownerId", "type", "active", "version" DESC);

ALTER TABLE "RecruiterEmailSettings"
ADD CONSTRAINT "RecruiterEmailSettings_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RecruiterEmailTemplate"
ADD CONSTRAINT "RecruiterEmailTemplate_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
