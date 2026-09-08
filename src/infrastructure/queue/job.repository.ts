// ============================================================================
// Durable queue repository (Phase 5.2). Straight Prisma over QueueJob; no raw
// SQL needed:
// - claim: guarded updateMany (WHERE status = PENDING) dong vai tro lock-toi -
//   moi job chi duoc claim boi dung mot worker ngay ca khi claimBatch chay
//   song song (updateMany atomic).
// - complete/retry/fail: guard status = RUNNING de khong bao gio chot trang thai
//   len job da bi recoverStaleLocks reset.
// - create-or-reuse enqueue: idempotencyKey unique; FAILED cu duoc re-schedule.
// ============================================================================
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  DEFAULT_MAX_ATTEMPTS,
  computeRetryDelayMs,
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

// ---------------------------------------------------------------------------
// Claim + lifecycle
// ---------------------------------------------------------------------------

export interface ClaimBatchOptions {
  workerId: string;
  batchSize: number;
  types: QueueJobType[];
  now?: Date;
}

// Atomic claim: guarded updateMany claim tung job 1 lan. attempts incremented
// tai claim de crash (chua complete) van tinh la 1 attempt. Lock gia tren chi
// duoc giai phong boi complete/retry/fail hoac recoverStaleLocks.
export async function claimBatch(
  options: ClaimBatchOptions,
): Promise<Awaited<ReturnType<typeof prisma.queueJob.findMany>>> {
  const now = options.now ?? new Date();
  return prisma.$transaction(async (tx) => {
    const candidates = await tx.queueJob.findMany({
      where: {
        status: "PENDING",
        nextRunAt: { lte: now },
        type: { in: options.types },
      },
      orderBy: { nextRunAt: "asc" },
      take: options.batchSize,
    });
    const claimedIds: string[] = [];
    for (const candidate of candidates) {
      const updated = await tx.queueJob.updateMany({
        where: { id: candidate.id, status: "PENDING" },
        data: {
          status: "RUNNING",
          lockedAt: now,
          lockedBy: options.workerId,
          attempts: { increment: 1 },
          lastError: null,
        },
      });
      if (updated.count === 1) claimedIds.push(candidate.id);
    }
    if (claimedIds.length === 0) return [];
    return tx.queueJob.findMany({
      where: { id: { in: claimedIds } },
      orderBy: { nextRunAt: "asc" },
    });
  });
}

export async function completeJob(id: string): Promise<boolean> {
  const updated = await prisma.queueJob.updateMany({
    where: { id, status: "RUNNING" },
    data: {
      status: "SUCCEEDED",
      completedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: null,
    },
  });
  return updated.count === 1;
}

// Transient failure: ve PENDING + nextRunAt theo backoff (cap). Neighbor worker
// chi claim lai khi nextRunAt <= now; process termination -> recoverStaleLocks.
export async function retryJob(
  id: string,
  options: { error: string; nextRunAt: Date },
): Promise<boolean> {
  const updated = await prisma.queueJob.updateMany({
    where: { id, status: "RUNNING" },
    data: {
      status: "PENDING",
      nextRunAt: options.nextRunAt,
      lockedAt: null,
      lockedBy: null,
      lastError: options.error,
    },
  });
  return updated.count === 1;
}

export async function failJob(
  id: string,
  options: { error: string },
): Promise<boolean> {
  const updated = await prisma.queueJob.updateMany({
    where: { id, status: "RUNNING" },
    data: {
      status: "FAILED",
      completedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: options.error,
    },
  });
  return updated.count === 1;
}

// ---------------------------------------------------------------------------
// Stale lock recovery
// ---------------------------------------------------------------------------

export interface RecoverStaleLocksOptions {
  lockTimeoutMs: number;
  now?: Date;
}

// RUNNING qua han -> neu con attempts -> PENDING + backoff theo so attempt;
// da dat maxAttempts -> FAILED (JOB_LOCK_TIMEOUT). Guard status = RUNNING de
// khong dong thoi chot trang thai cua job dang duoc worker khac claim/recover.
export async function recoverStaleLocks(
  options: RecoverStaleLocksOptions,
): Promise<number> {
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - options.lockTimeoutMs);
  const stale = await prisma.queueJob.findMany({
    where: { status: "RUNNING", lockedAt: { lt: cutoff } },
    select: { id: true, attempts: true, maxAttempts: true },
  });
  let recovered = 0;
  for (const row of stale) {
    const updated =
      row.attempts >= row.maxAttempts
        ? await prisma.queueJob.updateMany({
            where: { id: row.id, status: "RUNNING" },
            data: {
              status: "FAILED",
              completedAt: new Date(),
              lockedAt: null,
              lockedBy: null,
              lastError: "JOB_LOCK_TIMEOUT",
            },
          })
        : await prisma.queueJob.updateMany({
            where: { id: row.id, status: "RUNNING" },
            data: {
              status: "PENDING",
              nextRunAt: new Date(
                now.getTime() + computeRetryDelayMs(row.attempts),
              ),
              lockedAt: null,
              lockedBy: null,
              lastError: "JOB_LOCK_RECOVERED",
            },
          });
    recovered += updated.count;
  }
  return recovered;
}

export type QueueJobStatusEnum = QueueJobStatus;