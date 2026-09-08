// P5.2: Unit test cho durable queue domain contract (pure, khong DB).
import { describe, it, expect } from "vitest";
import {
  computeRetryDelayMs,
  isRetryableJobError,
  parseResumeJobKey,
  evaluateApplicationJobKey,
  resumeEvaluationSignature,
  DEFAULT_RETRY_MAX_MS,
} from "@/domain/jobs";

describe("computeRetryDelayMs", () => {
  it("backoff exponential co base 1000ms", () => {
    expect(computeRetryDelayMs(1)).toBe(1_000);
    expect(computeRetryDelayMs(2)).toBe(2_000);
    expect(computeRetryDelayMs(3)).toBe(4_000);
  });

  it("luon cap tai maxMs va khong bao gio nho hon base", () => {
    expect(computeRetryDelayMs(30)).toBe(DEFAULT_RETRY_MAX_MS);
    expect(computeRetryDelayMs(0)).toBe(1_000);
    expect(computeRetryDelayMs(-5)).toBe(1_000);
    expect(computeRetryDelayMs(1.9)).toBe(1_000);
  });
});

describe("isRetryableJobError", () => {
  it("transient code duoc retry", () => {
    expect(isRetryableJobError("AI_PROVIDER_TIMEOUT")).toBe(true);
    expect(isRetryableJobError("AI_PROVIDER_UNAVAILABLE")).toBe(true);
    expect(isRetryableJobError("AI_RATE_LIMITED")).toBe(true);
    expect(isRetryableJobError("AI_INVALID_JSON")).toBe(true);
    expect(isRetryableJobError("PARSE_STORE_FAILED")).toBe(true);
    expect(isRetryableJobError("RESUME_FILE_MISSING")).toBe(true);
  });

  it("permanent code / unknown / null KHONG duoc retry", () => {
    expect(isRetryableJobError("AI_SCHEMA_INVALID")).toBe(false);
    expect(isRetryableJobError("PARSE_EMPTY")).toBe(false);
    expect(isRetryableJobError("PARSE_FAILED")).toBe(false);
    expect(isRetryableJobError("EVALUATION_ON_HR_DECISION")).toBe(false);
    expect(isRetryableJobError("SOMETHING_NEW")).toBe(false);
    expect(isRetryableJobError(null)).toBe(false);
    expect(isRetryableJobError(undefined)).toBe(false);
  });
});

describe("idempotency keys", () => {
  it("parse key deterministic", () => {
    expect(parseResumeJobKey("app-1")).toBe("parse-resume:app-1");
    expect(parseResumeJobKey("app-1")).toBe(parseResumeJobKey("app-1"));
    expect(parseResumeJobKey("app-1")).not.toBe(parseResumeJobKey("app-2"));
  });

  it("evaluation key gom signature de reparse doi content sinh key moi", () => {
    const sigA = resumeEvaluationSignature(
      { title: "A", department: "Eng" },
      { parserVersion: "p1", displayText: "x" },
    );
    const sigB = resumeEvaluationSignature(
      { title: "A", department: "Eng" },
      { parserVersion: "p1", displayText: "X" },
    );
    expect(sigA).not.toBe(sigB);
    const k1 = evaluateApplicationJobKey("app-1", sigA);
    const k2 = evaluateApplicationJobKey("app-1", sigA);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(evaluateApplicationJobKey("app-2", sigA));
  });

  it("signature phan dinh job options (vi tri, loai ky nang)", () => {
    const base = { title: "FE", requiredSkills: ["React"], niceToHaveSkills: ["TS"] };
    const a = resumeEvaluationSignature(base, null);
    const b = resumeEvaluationSignature({ ...base, requiredSkills: ["React", "Node"] }, null);
    const c = resumeEvaluationSignature(base, null);
    expect(a).not.toBe(b);
    expect(a).toBe(c);
  });
});