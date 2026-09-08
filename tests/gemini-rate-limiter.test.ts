import { beforeEach, describe, expect, it } from "vitest";
import { GeminiRateLimiter } from "@/infrastructure/ai/gemini-rate-limiter";

describe("GeminiRateLimiter", () => {
  beforeEach(() => GeminiRateLimiter.resetForTests());

  it("enforces requests per minute", () => {
    const limiter = new GeminiRateLimiter({
      requestsPerMinute: 2,
      tokensPerMinute: 1000,
      requestsPerDay: 10,
    });
    limiter.reserve(10, 1_000_000);
    limiter.reserve(10, 1_000_001);
    expect(() => limiter.reserve(10, 1_000_002)).toThrow("GEMINI_RPM_LIMIT");
  });

  it("enforces tokens per minute", () => {
    const limiter = new GeminiRateLimiter({
      requestsPerMinute: 5,
      tokensPerMinute: 100,
      requestsPerDay: 10,
    });
    limiter.reserve(60, 1_000_000);
    expect(() => limiter.reserve(41, 1_000_001)).toThrow("GEMINI_TPM_LIMIT");
  });

  it("enforces requests per day after minute window expires", () => {
    const limiter = new GeminiRateLimiter({
      requestsPerMinute: 5,
      tokensPerMinute: 1000,
      requestsPerDay: 2,
    });
    limiter.reserve(10, 1_000_000);
    limiter.reserve(10, 1_061_000);
    expect(() => limiter.reserve(10, 1_122_000)).toThrow("GEMINI_RPD_LIMIT");
  });

  it("tracks quota independently for each API key bucket", () => {
    const quota = {
      requestsPerMinute: 1,
      tokensPerMinute: 1000,
      requestsPerDay: 10,
    };
    const first = new GeminiRateLimiter(quota, "key-1");
    const second = new GeminiRateLimiter(quota, "key-2");
    first.reserve(10, 1_000_000);
    second.reserve(10, 1_000_000);
    expect(() => first.reserve(10, 1_000_001)).toThrow("GEMINI_RPM_LIMIT");
    expect(() => second.reserve(10, 1_000_001)).toThrow("GEMINI_RPM_LIMIT");
  });
});
