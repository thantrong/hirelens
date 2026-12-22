// ============================================================================
// Durable queue repository (Phase 5.2). Straight Prisma over QueueJob; no raw
// SQL needed:
// - execution lifecycle is implemented in job-lifecycle.ts with lease fencing.
// - create-or-reuse enqueue: idempotencyKey unique; FAILED cu duoc re-schedule.
// ============================================================================
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  DEFAULT_MAX_ATTEMPTS,
  type JobPayload,
} from "@/domain/jobs";
import type {
  QueueJobType,
  QueueJobStatus,
} from "@/domain/enums";

export type { QueueJob as QueueJobRow } from "@/generated/prisma/client";

export interface EnqueueJobInput {
  type: QueueJobType;
  payload: JobPayload;
  idempotencyKey: string;
  maxAttempts?: number;
  tx?: Prisma.TransactionClient;
}

function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code?: unknown }).code === "P2002"
  );
}

// Create-or-reuse: PENDING/RUNNING/SUCCEEDED -> reuse row (idempotent).
// FAILED -> re-schedule ve PENDING (attempts reset) de cho phep retry thu cong.
// Race create -> unique violation -> doc lai row da co (giong evaluation idempotency).
export async function enqueueJob(
  input: EnqueueJobInput,
): Promise<Awaited<ReturnType<typeof prisma.queueJob.create>>> {
  const client = input.tx?.queueJob ?? prisma.queueJob;
  const existing = await client.findFirst({
    where: {
      idempotencyKey: input.idempotencyKey,
      status: { in: ["PENDING", "RUNNING", "SUCCEEDED"] },
    },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return existing;

  const failed = await client.findFirst({
    where: { idempotencyKey: input.idempotencyKey, status: "FAILED" },
    orderBy: { createdAt: "desc" },
  });
  if (failed) {
    return client.update({
      where: { id: failed.id },
      data: {
        status: "PENDING",
        attempts: 0,
        nextRunAt: new Date(),
        lockedAt: null,
        lockedBy: null,
        lastError: null,
        payload: input.payload as Prisma.InputJsonValue,
      },
    });
  }

  try {
    return await client.create({
      data: {
        type: input.type,
        payload: input.payload as Prisma.InputJsonValue,
        idempotencyKey: input.idempotencyKey,
        maxAttempts: input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      },
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const concurrent = await client.findFirst({
        where: { idempotencyKey: input.idempotencyKey },
        orderBy: { createdAt: "desc" },
      });
      if (concurrent) return concurrent;
    }
    throw e;
  }
}

// Preserve the repository import surface for callers; lifecycle persistence
// is separate from enqueue/idempotency.
export {
  claimBatch, completeJob, retryJob, failJob, recoverStaleLocks,
  type ClaimBatchOptions, type RecoverStaleLocksOptions, type QueueClaim,
} from "@/infrastructure/queue/job-lifecycle";

export type QueueJobStatusEnum = QueueJobStatus;