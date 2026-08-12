// P1.3 regression: Job filter validation - invalid value khong crash, khong leak
// Prisma. parseJobsQuery tra ve safe defaults thay vi nem exception.
import { describe, it, expect } from "vitest";
import { ListJobsQuerySchema, parseJobsQuery } from "@/services/job.service";

describe("Job query validation (P1.3)", () => {
  it("status hop le (OPEN/CLOSED) duoc schema chap nhan", () => {
    expect(ListJobsQuerySchema.safeParse({ status: "OPEN" }).success).toBe(true);
    expect(ListJobsQuerySchema.safeParse({ status: "CLOSED" }).success).toBe(true);
  });

  it("status INVALID bi schema tu choi", () => {
    expect(ListJobsQuerySchema.safeParse({ status: "INVALID" }).success).toBe(false);
  });

  it("parseJobsQuery: invalid -> safe defaults ({}), khong crash", () => {
    expect(parseJobsQuery({ status: "INVALID" })).toEqual({});
    expect(parseJobsQuery({ status: "INVALID", search: "abc" })).toEqual({});
    expect(parseJobsQuery({})).toEqual({});
  });

  it("parseJobsQuery: hop le -> giu nguyen filter", () => {
    expect(parseJobsQuery({ status: "OPEN" })).toEqual({ status: "OPEN" });
    expect(parseJobsQuery({ search: "Data" })).toEqual({ search: "Data" });
    expect(parseJobsQuery({ status: "CLOSED", search: "Eng" })).toEqual({
      status: "CLOSED",
      search: "Eng",
    });
  });
});
