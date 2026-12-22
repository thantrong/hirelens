import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateMany, findMany } = vi.hoisted(() => ({
  updateMany: vi.fn(),
  findMany: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { queueJob: { updateMany, findMany } },
}));

import {
  completeJob, failJob, recoverStaleLocks, retryJob,
} from "@/infrastructure/queue/job.repository";

const old = {
  id: "job-1",
  lockedBy: "worker-a",
  lockedAt: new Date("2026-01-01T00:00:00Z"),
  attempts: 1,
  maxAttempts: 3,
};
const current = {
  ...old,
  lockedBy: "worker-b",
  lockedAt: new Date("2026-01-01T00:05:00Z"),
  attempts: 2,
  status: "RUNNING",
};

describe("queue lease fencing", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Simulate the DB evaluating the WHERE against a job already reclaimed
    // by another worker. A status-only predicate incorrectly matches it.
    updateMany.mockImplementation(async ({ where }) => {
      const matched = Object.entries(where).every(([key, value]) => {
        const actual = current[key as keyof typeof current];
        return actual instanceof Date && value instanceof Date
          ? actual.getTime() === value.getTime()
          : actual === value;
      });
      return { count: matched ? 1 : 0 };
    });
  });

  it("does not let an expired worker complete a reclaimed job", async () => {
    expect(await completeJob(old.id, old)).toBe(false);
  });

  it("does not let an expired worker retry a reclaimed job", async () => {
    expect(await retryJob(old.id, {
      error: "TEMPORARY", nextRunAt: new Date(), claim: old,
    })).toBe(false);
  });

  it("does not let an expired worker fail a reclaimed job", async () => {
    expect(await failJob(old.id, { error: "FAILED", claim: old })).toBe(false);
  });

  it("lets the current lease complete", async () => {
    expect(await completeJob(current.id, current)).toBe(true);
  });

  it("does not recover a stale snapshot that another worker already reclaimed", async () => {
    findMany.mockResolvedValue([old]);
    expect(await recoverStaleLocks({
      now: new Date("2026-01-01T00:05:01Z"), lockTimeoutMs: 60_000,
    })).toBe(0);
  });
});
