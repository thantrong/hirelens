import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiProvider } from "@/infrastructure/ai/gemini.provider";
import { GeminiRateLimiter } from "@/infrastructure/ai/gemini-rate-limiter";

const config = {
  baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  model: "gemini-3.5-flash-lite",
  apiKey: "test-secret-key",
  timeoutMs: 1000,
  maxRetries: 0,
  temperature: 0,
  maxOutputTokens: 1000,
  maxInputTokens: 100_000,
  thinkingLevel: "low" as const,
  demoOnly: true,
  quota: {
    requestsPerMinute: 5,
    tokensPerMinute: 250_000,
    requestsPerDay: 20,
  },
};

describe("GeminiProvider", () => {
  beforeEach(() => GeminiRateLimiter.resetForTests());
  afterEach(() => vi.unstubAllGlobals());

  it("uses native structured output and parses non-thought text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { thought: true, text: "private reasoning" },
                { text: '{"candidatePatches":[]}' },
              ],
            },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const provider = new GeminiProvider(config);

    await expect(
      provider.understandResume({
        evidenceUnits: [],
        candidateFields: [],
        warnings: [],
      }),
    ).resolves.toEqual({ candidatePatches: [] });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("models/gemini-3.5-flash-lite:generateContent");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
      "test-secret-key",
    );
    const body = JSON.parse(String(init.body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.type).toBe("object");
    expect(
      body.generationConfig.responseJsonSchema.properties.candidatePatches,
    ).toBeDefined();
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("low");
  });

  it("maps provider quota errors without exposing response payload", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: { message: "secret upstream detail" } },
            { status: 429 },
          ),
        ),
    );
    const provider = new GeminiProvider(config);
    await expect(
      provider.understandResume({
        evidenceUnits: [],
        candidateFields: [],
        warnings: [],
      }),
    ).rejects.toMatchObject({
      code: "AI_RATE_LIMITED",
      message: "Gemini provider status 429",
    });
  });

  it("rebuilds Gemini excerpts from ordered evidence source IDs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      candidatePatches: [
                        {
                          value: "valid@example.com",
                          evidence: [
                            { sourceIds: ["e2", "e1"], excerpt: "paraphrased" },
                          ],
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      ),
    );
    const provider = new GeminiProvider(config);
    const result = (await provider.understandResume({
      evidenceUnits: [
        { id: "e1", page: 1, text: "Exact first line" },
        { id: "e2", page: 1, text: "Exact second line" },
      ],
      candidateFields: [],
      warnings: [],
    })) as {
      candidatePatches: Array<{
        evidence: Array<{ excerpt: string }>;
      }>;
    };
    expect(result.candidatePatches[0].evidence[0].excerpt).toBe(
      "Exact first line…Exact second line",
    );
    expect(
      (result.candidatePatches[0].evidence[0] as { sourceIds?: string[] })
        .sourceIds,
    ).toEqual(["e1", "e2"]);
  });

  it("drops empty Candidate patches returned by Gemini", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      candidatePatches: [
                        { field: "location", value: "", evidence: [] },
                        { field: "email", value: "valid@example.com", evidence: [] },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      ),
    );
    const provider = new GeminiProvider(config);
    const result = (await provider.understandResume({
      evidenceUnits: [],
      candidateFields: [],
      warnings: [],
    })) as { candidatePatches: Array<{ value: string }> };
    expect(result.candidatePatches.map((patch) => patch.value)).toEqual([
      "valid@example.com",
    ]);
  });

  it("rejects input above the configured per-stage budget before fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const provider = new GeminiProvider({ ...config, maxInputTokens: 10 });
    await expect(
      provider.understandResume({
        evidenceUnits: [{ id: "e1", page: 1, text: "x".repeat(1000) }],
        candidateFields: [],
        warnings: [],
      }),
    ).rejects.toMatchObject({ code: "AI_INPUT_TOO_LARGE" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
