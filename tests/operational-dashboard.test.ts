import { describe, expect, it } from "vitest";
import {
  buildFunnelMetrics,
  OperationalViewSchema,
} from "@/domain/operational-dashboard";

describe("Operational dashboard domain", () => {
  it("giu operational view tach biet voi Application status", () => {
    expect(OperationalViewSchema.safeParse("READY_FOR_REVIEW").success).toBe(true);
    expect(OperationalViewSchema.safeParse("SCREENED").success).toBe(false);
  });

  it("tinh funnel rate tren tong ho so tiep nhan va xu ly tap rong", () => {
    expect(
      buildFunnelMetrics({
        RECEIVED: 10,
        PARSED: 8,
        EVALUATED: 6,
        VIEWED: 5,
        SHORTLISTED: 3,
        INTERVIEW: 2,
      }).map(({ stage, rate }) => [stage, rate]),
    ).toEqual([
      ["RECEIVED", 100],
      ["PARSED", 80],
      ["EVALUATED", 60],
      ["VIEWED", 50],
      ["SHORTLISTED", 30],
      ["INTERVIEW", 20],
    ]);

    expect(
      buildFunnelMetrics({
        RECEIVED: 0,
        PARSED: 0,
        EVALUATED: 0,
        VIEWED: 0,
        SHORTLISTED: 0,
        INTERVIEW: 0,
      }).every((stage) => stage.rate === 0),
    ).toBe(true);
  });
});
