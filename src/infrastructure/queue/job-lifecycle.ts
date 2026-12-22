// Queue execution persistence: claim, settle and recover a specific lease.
// A RUNNING status is not sufficient ownership after a stale lock is reclaimed.
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { computeRetryDelayMs } from "@/domain/jobs";
import type { QueueJobType } from "@/domain/enums";
import type { QueueJob as QueueJobRow } from "@/generated/prisma/client";

export type QueueClaim = Pick<QueueJobRow, "lockedAt" | "lockedBy" | "attempts">;

function leaseWhere(id: string, claim: QueueClaim) {
  return {
    id,
    status: "RUNNING" as const,
    lockedAt: claim.lockedAt,
    lockedBy: claim.lockedBy,
    attempts: claim.attempts,
  };
}

function hasLease(claim: QueueClaim): boolean {
  return claim.lockedAt !== null && claim.lockedBy !== null;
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
          lockedBy: `${options.workerId}:${randomUUID()}`,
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

export async function completeJob(id: string, claim: QueueClaim): Promise<boolean> {
  if (!hasLease(claim)) return false;
  const updated = await prisma.queueJob.updateMany({
    where: leaseWhere(id, claim),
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
  options: { error: string; nextRunAt: Date; claim: QueueClaim },
): Promise<boolean> {
  if (!hasLease(options.claim)) return false;
  const updated = await prisma.queueJob.updateMany({
    where: leaseWhere(id, options.claim),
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
  options: { error: string; claim: QueueClaim },
): Promise<boolean> {
  if (!hasLease(options.claim)) return false;
  const updated = await prisma.queueJob.updateMany({
    where: leaseWhere(id, options.claim),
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
// da dat maxAttempts -> FAILED (JOB_LOCK_TIMEOUT). Guard the exact lease
// observed in the stale scan, not a newer lease created by another worker.
export async function recoverStaleLocks(
  options: RecoverStaleLocksOptions,
): Promise<number> {
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - options.lockTimeoutMs);
  const stale = await prisma.queueJob.findMany({
    where: { status: "RUNNING", lockedAt: { lt: cutoff } },
    select: { id: true, attempts: true, maxAttempts: true, lockedAt: true, lockedBy: true },
  });
  let recovered = 0;
  for (const row of stale) {
    const updated =
      row.attempts >= row.maxAttempts
        ? await prisma.queueJob.updateMany({
            where: leaseWhere(row.id, row),
            data: {
              status: "FAILED",
              completedAt: new Date(),
              lockedAt: null,
              lockedBy: null,
              lastError: "JOB_LOCK_TIMEOUT",
            },
          })
        : await prisma.queueJob.updateMany({
            where: leaseWhere(row.id, row),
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
