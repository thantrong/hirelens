import { afterEach, describe, expect, it, vi } from "vitest";
import { AiProviderError } from "@/infrastructure/ai/ai-provider";
import {
  buildAiProviderFromConfig,
  getAiProvider,
  OpenCodeZenProvider,
} from "@/infrastructure/ai";
import { GeminiRateLimiter } from "@/infrastructure/ai/gemini-rate-limiter";
import { prisma } from "@/lib/prisma";
import {
  invalidateSystemSettingsCache,
  saveSystemSettings,
} from "@/services/system-settings.service";
import { createUser, authCtx, resetDb } from "./helpers";

const ORIGINAL_ENV = { ...process.env };

afterEach(async () => {
  process.env = { ...ORIGINAL_ENV };
  GeminiRateLimiter.resetForTests();
  vi.unstubAllGlobals();
  await resetDb();
});

describe("AI provider configuration", () => {
  it("requires an explicit provider selection", async () => {
    delete process.env.AI_PROVIDER;
    delete process.env.AI_API_KEY;
    await expect(getAiProvider()).rejects.toThrowError(AiProviderError);
  });

  it("only uses fake provider when explicitly configured", async () => {
    process.env.AI_PROVIDER = "fake";
    delete process.env.AI_API_KEY;
    expect((await getAiProvider()).metadata().provider).toBe("fake");
  });

  it("does not silently fall back to fake when live provider has no key", async () => {
    process.env.AI_PROVIDER = "opencode-zen";
    delete process.env.AI_API_KEY;
    await expect(getAiProvider()).rejects.toThrowError(AiProviderError);
  });

  it("rejects invalid numeric provider settings", async () => {
    process.env.AI_PROVIDER = "opencode-zen";
    process.env.AI_API_KEY = "test-key";
    process.env.AI_TIMEOUT_MS = "not-a-number";
    await expect(getAiProvider()).rejects.toThrowError(AiProviderError);
  });

  it("creates Gemini only when its key is configured", async () => {
    process.env.AI_PROVIDER = "gemini";
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS;
    await expect(getAiProvider()).rejects.toThrowError(AiProviderError);

    process.env.GEMINI_API_KEY = "test-key";
    process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
    expect((await getAiProvider()).metadata()).toMatchObject({
      provider: "google-gemini",
      model: "gemini-3.5-flash-lite",
      supportsStrictSchema: true,
    });
  });
});

describe("AI provider DB-first resolution (in-app settings)", () => {
  it("SystemSetting thang env: key trong DB duoc uu tien", async () => {
    const admin = await createUser("ai-db@test.dev", "ADMIN");
    process.env.AI_PROVIDER = "gemini";
    process.env.GEMINI_API_KEY = "env-key";
    process.env.GEMINI_MODEL = "env-model";

    await saveSystemSettings(authCtx(admin), {
      ai: { provider: "gemini", geminiApiKeys: "db-key-1", model: "db-model" },
    });
    invalidateSystemSettingsCache();

    const provider = await getAiProvider();
    expect(provider.metadata()).toMatchObject({
      provider: "google-gemini",
      model: "db-model",
    });

    // DB trong -> fallback env
    await prisma.systemSetting.deleteMany();
    invalidateSystemSettingsCache();
    const fallback = await getAiProvider();
    expect(fallback.metadata()).toMatchObject({ model: "env-model" });
  });

  it("buildAiProviderFromConfig: sync builder khong doc DB", () => {
    expect(() =>
      buildAiProviderFromConfig({
        provider: null,
        geminiApiKeys: [],
        model: null,
        opencodeApiKey: null,
      }),
    ).toThrowError(AiProviderError);

    const fake = buildAiProviderFromConfig({
      provider: "fake",
      geminiApiKeys: [],
      model: null,
      opencodeApiKey: null,
    });
    expect(fake.metadata().provider).toBe("fake");

    const gemini = buildAiProviderFromConfig({
      provider: "gemini",
      geminiApiKeys: ["k1", "k2"],
      model: "m",
      opencodeApiKey: null,
    });
    expect(gemini.metadata()).toMatchObject({
      provider: "google-gemini",
      model: "m",
    });
  });
});

describe("OpenCode Zen adapter", () => {
  const config = {
    baseUrl: "https://example.test/v1",
    model: "test-model",
    apiKey: "test-key",
    timeoutMs: 1000,
    maxRetries: 2,
    temperature: 0,
    maxTokens: 100,
    demoOnly: true,
  };

  it("does not retry authentication failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenCodeZenProvider(config);

    await expect(
      provider.understandResume({
        evidenceUnits: [],
        candidateFields: [],
        warnings: [],
      }),
    ).rejects.toMatchObject({ code: "AI_PROVIDER_UNAVAILABLE" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a transient response and parses fenced JSON", async () => {
    const fenced = "\u0060\u0060\u0060json\n{\"ok\":true}\n\u0060\u0060\u0060";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("", { status: 503, headers: { "Retry-After": "0" } }),
      )
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: fenced } }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenCodeZenProvider(config);

    await expect(
      provider.understandResume({
        evidenceUnits: [],
        candidateFields: [],
        warnings: [],
      }),
    ).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
