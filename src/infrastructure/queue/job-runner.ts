// ============================================================================
// Durable queue runner (Phase 5.2). Drain mot batch cong viec:
//   1. recoverStaleLocks (an toan, khong double-settle).
//   2. claimBatch atomic theo types co handler.
//   3. Xu ly voi concurrency gioi han; transient -> retry (backoff cap),
//      permanent / het attempts -> FAILED.
// scheduleLocalDrain: best-effort local drain cho demo/test. Task luon duoc
// ghi durably truoc khi goi drain -> process termination de lai viec chua
// hoan tat dang PENDING/RUNNING co the recover.
// ============================================================================
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  claimBatch,
  completeJob,
  recoverStaleLocks,
  retryJob,
  failJob,
} from "@/infrastructure/queue/job.repository";
import {
  runParseResumeJob,
  runEvaluateApplicationJob,
  runProcessInboundEmailJob,
  runSendOutboundEmailJob,
} from "@/infrastructure/queue/handlers";
import {
  computeRetryDelayMs,
  DEFAULT_DRAIN_BATCH,
  DEFAULT_DRAIN_CONCURRENCY,
  DEFAULT_LOCK_TIMEOUT_MS,
} from "@/domain/jobs";
import type { QueueJobType } from "@/domain/enums";
import type {
  QueueJob as QueueJobRow,
} from "@/generated/prisma/client";

// Chi drain cac type co handler that su. Gmail outbound send (Phase 5.5) chi
// chay sau khi HR confirm -> snapshot + durable job duoc ghi truoc.
export const RUNNER_TYPES: QueueJobType[] = [
  "PARSE_RESUME",
  "EVALUATE_APPLICATION",
  "PROCESS_INBOUND_EMAIL",
  "SEND_OUTBOUND_EMAIL",
];
const RUNNER_TYPE_SET = new Set<QueueJobType>(RUNNER_TYPES);

export type HandlerResult =
  | { ok: true }
  | { ok: false; error: string; retryable: boolean };

export type JobHandler = (job: QueueJobRow) => Promise<HandlerResult>;

export interface DrainOptions {
  /** Batch size (so job claim tren 1 spotlight). */
  limit?: number;
  /** Worker chay song song toi da bao nhieu job cung luc. */
  concurrency?: number;
  /** Chi claim cac type nay (mac dinh RUNNER_TYPES). */
  types?: QueueJobType[];
  lockTimeoutMs?: number;
  workerId?: string;
  now?: Date;
}

export interface DrainStats {
  recoveredStale: number;
  claimed: number;
  succeeded: number;
  retried: number;
  failed: number;
  unhandled: number;
  superseded: number;
  remainingPending: number;
}

export async function runDrainOnce(
  options: DrainOptions = {},
): Promise<DrainStats> {
  const limit = options.limit ?? DEFAULT_DRAIN_BATCH;
  const concurrency = options.concurrency ?? DEFAULT_DRAIN_CONCURRENCY;
  const requestedTypes =
    options.types && options.types.length > 0
      ? options.types
      : RUNNER_TYPES;
  // Never claim a type before its handler exists. Leaving it PENDING is safer
  // than stranding it in RUNNING until stale-lock recovery.
  const types = requestedTypes.filter((type) => RUNNER_TYPE_SET.has(type));
  const lockTimeoutMs = options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const workerId = options.workerId ?? `local-${randomUUID()}`;
  const now = options.now ?? new Date();

  const recoveredStale = await recoverStaleLocks({ lockTimeoutMs, now });
  const jobs =
    types.length > 0
      ? await claimBatch({ workerId, batchSize: limit, types, now })
      : [];

  const stats: DrainStats = {
    recoveredStale,
    claimed: jobs.length,
    succeeded: 0,
    retried: 0,
    failed: 0,
    unhandled: 0,
    superseded: 0,
    remainingPending: 0,
  };

  await runWithConcurrency(jobs, concurrency, async (job) => {
    let handler: JobHandler;
    switch (job.type) {
      case "PARSE_RESUME":
        handler = runParseResumeJob;
        break;
      case "EVALUATE_APPLICATION":
        handler = runEvaluateApplicationJob;
        break;
      case "PROCESS_INBOUND_EMAIL":
        handler = runProcessInboundEmailJob;
        break;
      case "SEND_OUTBOUND_EMAIL":
        handler = runSendOutboundEmailJob;
        break;
      default: {
        stats.unhandled++;
        return;
      }
    }

    let result: HandlerResult;
    try {
      result = await handler(job);
    } catch (e) {
      // Handler throw unexpected -> coi nhu transient de khong danh mat job.
      result = {
        ok: false,
        error: e instanceof Error ? e.message : "UNKNOWN_ERROR",
        retryable: true,
      };
    }

    if (result.ok) {
      if (await completeJob(job.id, job)) stats.succeeded++;
      else stats.superseded++;
      return;
    }
    if (result.retryable && job.attempts < job.maxAttempts) {
      const retryDelay =
        result.error === "EVALUATION_IN_PROGRESS"
          ? DEFAULT_LOCK_TIMEOUT_MS
          : computeRetryDelayMs(job.attempts);
      const nextRunAt = new Date(now.getTime() + retryDelay);
      if (await retryJob(job.id, { error: result.error, nextRunAt, claim: job })) {
        stats.retried++;
      } else {
        stats.superseded++;
      }
      return;
    }
    if (await failJob(job.id, { error: result.error, claim: job })) stats.failed++;
    else stats.superseded++;
  });

  stats.remainingPending = await prisma.queueJob.count({
    where: { status: "PENDING" },
  });
  return stats;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items];
  const workers = Array.from(
    { length: Math.min(Math.max(concurrency, 1), Math.max(items.length, 1)) },
    async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        await fn(item);
      }
    },
  );
  await Promise.all(workers);
}

// Best-effort local drain: goi saukhi durable row da ton tai. Neu process thoat
// giua chung -> job dang PENDING (chua claim) hoac RUNNING (recoverStaleLocks
// reset ve PENDING) -> viec khong bao gio bi mat.
let localDrainActive = false;
let localDrainRequested = false;

export function scheduleLocalDrain(): void {
  localDrainRequested = true;
  if (localDrainActive) return;

  localDrainActive = true;
  setImmediate(async () => {
    try {
      do {
        localDrainRequested = false;
        // Coalesce upload bursts into one runner so local concurrency remains
        // bounded even when many upload requests finish at the same time.
        for (let round = 0; round < 100; round++) {
          const stats = await runDrainOnce();
          if (stats.claimed > 0) {
            console.log(
              `[queue] local drain: claimed=${stats.claimed} succeeded=${stats.succeeded} retried=${stats.retried} failed=${stats.failed} pending=${stats.remainingPending}`,
            );
          }
          if (stats.claimed === 0) break;
        }
      } while (localDrainRequested);
    } catch (e) {
      console.error(
        "[queue] local drain failed:",
        e instanceof Error ? e.message : e,
      );
    } finally {
      localDrainActive = false;
      if (localDrainRequested) scheduleLocalDrain();
    }
  });
}
