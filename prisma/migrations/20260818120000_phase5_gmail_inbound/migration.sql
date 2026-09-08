-- Phase 5.3 is additive only: inbound metadata and relations. Existing ATS data
-- is not updated or removed.
CREATE TYPE "InboundEmailProvider" AS ENUM ('GMAIL');
CREATE TYPE "InboundMatchStatus" AS ENUM ('UNMATCHED', 'MATCHED', 'AMBIGUOUS');
CREATE TYPE "InboundProcessingStatus" AS ENUM ('UNMATCHED', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED');
CREATE TYPE "EmailAttachmentStatus" AS ENUM ('VALID', 'IGNORED', 'FAILED', 'PROCESSED');

CREATE TABLE "InboundEmail" (
    "id" TEXT NOT NULL,
    "recruiterId" TEXT NOT NULL,
    "mailboxAddress" TEXT NOT NULL,
    "provider" "InboundEmailProvider" NOT NULL DEFAULT 'GMAIL',
    "providerMessageId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "recipients" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "subject" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "matchStatus" "InboundMatchStatus" NOT NULL DEFAULT 'UNMATCHED',
    "processingStatus" "InboundProcessingStatus" NOT NULL DEFAULT 'UNMATCHED',
    "matchedJobId" TEXT,
    "matchMethod" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InboundEmail_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailAttachment" (
    "id" TEXT NOT NULL,
    "inboundEmailId" TEXT NOT NULL,
    "providerAttachmentId" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "sha256" TEXT,
    "storageKey" TEXT,
    "status" "EmailAttachmentStatus" NOT NULL,
    "reason" TEXT,
    "applicationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EmailAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InboundEmail_provider_mailboxAddress_providerMessageId_key" ON "InboundEmail"("provider", "mailboxAddress", "providerMessageId");
CREATE INDEX "InboundEmail_recruiterId_processingStatus_receivedAt_idx" ON "InboundEmail"("recruiterId", "processingStatus", "receivedAt" DESC);
CREATE INDEX "InboundEmail_matchedJobId_processingStatus_idx" ON "InboundEmail"("matchedJobId", "processingStatus");
CREATE INDEX "InboundEmail_matchStatus_receivedAt_idx" ON "InboundEmail"("matchStatus", "receivedAt" DESC);
CREATE UNIQUE INDEX "EmailAttachment_applicationId_key" ON "EmailAttachment"("applicationId");
CREATE UNIQUE INDEX "EmailAttachment_inboundEmailId_sha256_key" ON "EmailAttachment"("inboundEmailId", "sha256");
CREATE INDEX "EmailAttachment_inboundEmailId_status_idx" ON "EmailAttachment"("inboundEmailId", "status");

ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_recruiterId_fkey" FOREIGN KEY ("recruiterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InboundEmail" ADD CONSTRAINT "InboundEmail_matchedJobId_fkey" FOREIGN KEY ("matchedJobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "EmailAttachment_inboundEmailId_fkey" FOREIGN KEY ("inboundEmailId") REFERENCES "InboundEmail"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "EmailAttachment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;
