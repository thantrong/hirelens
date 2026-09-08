import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiProviderError, type AiProvider } from "@/infrastructure/ai/ai-provider";
import { GeminiKeyPoolProvider } from "@/infrastructure/ai/gemini-key-pool.provider";

const metadata = () => ({
  provider: "google-gemini",
  model: "gemini-3.5-flash-lite",
  demoOnly: true,
  supportsVision: true,
  supportsStrictSchema: true,
});

function provider(result: unknown): AiProvider {
  return {
    metadata,
    understandResume: vi.fn().mockImplementation(async () => {
      if (result instanceof Error) throw result;
      return result;
    }),
    evaluateAgainstJob: vi.fn().mockImplementation(async () => result),
    transcribeDocument: vi.fn().mockImplementation(async () => {
      if (result instanceof Error) throw result;
      return String(result);
    }),
    parseJobDescription: vi.fn().mockImplementation(async () => result),
  };
}

describe("GeminiKeyPoolProvider", () => {
  beforeEach(() => GeminiKeyPoolProvider.resetForTests());

  it("rotates successful calls across keys", async () => {
    const first = provider("first");
    const second = provider("second");
    const pool = new GeminiKeyPoolProvider([first, second], "rotation");
    const input = { evidenceUnits: [], candidateFields: [], warnings: [] };
    await expect(pool.understandResume(input)).resolves.toBe("first");
    await expect(pool.understandResume(input)).resolves.toBe("second");
  });

  it("falls back to another key on quota error", async () => {
    const limited = provider(
      new AiProviderError("AI_RATE_LIMITED", "quota", false),
    );
    const available = provider("ok");
    const pool = new GeminiKeyPoolProvider([limited, available], "fallback");
    await expect(
      pool.understandResume({
        evidenceUnits: [],
        candidateFields: [],
        warnings: [],
      }),
    ).resolves.toBe("ok");
  });

  it("does not repeat schema or data errors on another key", async () => {
    const invalid = provider(
      new AiProviderError("AI_INVALID_JSON", "invalid", false),
    );
    const unused = provider("unused");
    const pool = new GeminiKeyPoolProvider([invalid, unused], "no-retry");
    await expect(
      pool.understandResume({
        evidenceUnits: [],
        candidateFields: [],
        warnings: [],
      }),
    ).rejects.toMatchObject({ code: "AI_INVALID_JSON" });
    expect(unused.understandResume).not.toHaveBeenCalled();
  });
});
