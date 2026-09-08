-- Phase 5.2: durable background processing queue.
-- Safe for existing data: creates new enums + a new table only; no existing
-- column or row is altered, so historical applications/users are untouched.

CREATE TYPE "QueueJobType" AS ENUM (
  'PARSE_RESUME',
  'EVALUATE_APPLICATION',
  'PROCESS_INBOUND_EMAIL',
  'SEND_OUTBOUND_EMAIL'
);

CREATE TYPE "QueueJobStatus" AS ENUM (
  'PENDING',
  'RUNNING',
  'SUCCEEDED',
  'FAILED'
);

CREATE TABLE "QueueJob" (
    "id" TEXT NOT NULL,
    "type" "QueueJobType" NOT NULL,
    "status" "QueueJobStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB,
    "idempotencyKey" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QueueJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QueueJob_idempotencyKey_key"
ON "QueueJob"("idempotencyKey");

-- Claim runnable jobs efficiently: WHERE status = 'PENDING' AND nextRunAt <= NOW().
CREATE INDEX "QueueJob_status_nextRunAt_idx"
ON "QueueJob"("status", "nextRunAt");

CREATE INDEX "QueueJob_type_status_idx"
ON "QueueJob"("type", "status");

CREATE INDEX "QueueJob_createdAt_idx"
ON "QueueJob"("createdAt");