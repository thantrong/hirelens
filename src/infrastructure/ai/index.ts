// Provider factory. Validate config tai thoi diem goi (init), khong luc import -
// test dung fake provider khong can env AI.
//
// Resolution (Phase 5 in-app settings): SystemSetting (DB, ma hoa) -> env.
// getAiProvider() la async vi can doc DB; buildAiProviderFromConfig() la sync
// builder nhan config da resolve (de test khong can DB).
import type { AiProvider } from "@/infrastructure/ai/ai-provider";
import { AiProviderError } from "@/infrastructure/ai/ai-provider";
import { FakeAiProvider } from "@/infrastructure/ai/fake-ai.provider";
import { GeminiProvider } from "@/infrastructure/ai/gemini.provider";
import { GeminiKeyPoolProvider } from "@/infrastructure/ai/gemini-key-pool.provider";
import { OpenCodeZenProvider } from "@/infrastructure/ai/opencode-zen.provider";
import { resolveAiConfig } from "@/services/system-settings.service";

export { AiProviderError } from "@/infrastructure/ai/ai-provider";
export type {
  AiProvider,
  AiProviderMetadata,
  EvidenceUnit,
  JobEvaluationInput,
  JobSnapshot,
  ResumeUnderstandingInput,
} from "@/infrastructure/ai/ai-provider";
export { FakeAiProvider } from "@/infrastructure/ai/fake-ai.provider";
export { GeminiProvider } from "@/infrastructure/ai/gemini.provider";
export { GeminiKeyPoolProvider } from "@/infrastructure/ai/gemini-key-pool.provider";
export { OpenCodeZenProvider } from "@/infrastructure/ai/opencode-zen.provider";

export interface AiProviderResolvedConfig {
  provider: string | null;
  geminiApiKeys: string[];
  model: string | null;
  opencodeApiKey: string | null;
}

/** Sync builder: nhan config da resolve (DB hoac env), khong doc DB. */
export function buildAiProviderFromConfig(
  config: AiProviderResolvedConfig,
): AiProvider {
  const provider = config.provider;
  if (!provider) {
    throw new AiProviderError(
      "AI_PROVIDER_UNAVAILABLE",
      "AI_PROVIDER must be explicitly configured",
      false,
    );
  }
  if (provider === "fake") {
    return new FakeAiProvider();
  }
  if (provider === "opencode-zen") {
    const apiKey = config.opencodeApiKey;
    if (!apiKey) {
      throw new AiProviderError(
        "AI_PROVIDER_UNAVAILABLE",
        "AI_API_KEY is required when AI_PROVIDER=opencode-zen",
        false,
      );
    }
    return new OpenCodeZenProvider({
      baseUrl: process.env.AI_BASE_URL ?? "https://opencode.ai/zen/v1",
      model: process.env.AI_MODEL ?? "nemotron-3-ultra-free",
      apiKey,
      timeoutMs: readNumberEnv("AI_TIMEOUT_MS", 75000, { min: 1 }),
      maxRetries: readNumberEnv("AI_MAX_RETRIES", 0, { min: 0, integer: true }),
      temperature: readNumberEnv("AI_TEMPERATURE", 0, { min: 0, max: 2 }),
      maxTokens: readNumberEnv("AI_MAX_TOKENS", 8000, {
        min: 1,
        integer: true,
      }),
      demoOnly: process.env.AI_DEMO_ONLY !== "false",
    });
  }
  if (provider === "gemini") {
    const apiKeys = config.geminiApiKeys;
    if (apiKeys.length === 0) {
      throw new AiProviderError(
        "AI_PROVIDER_UNAVAILABLE",
        "GEMINI_API_KEYS or GEMINI_API_KEY is required when AI_PROVIDER=gemini",
        false,
      );
    }
    const sharedConfig = {
      baseUrl:
        process.env.GEMINI_BASE_URL ??
        "https://generativelanguage.googleapis.com/v1beta",
      model: config.model ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
      timeoutMs: readNumberEnv("GEMINI_TIMEOUT_MS", 120000, { min: 1 }),
      maxRetries: readNumberEnv("GEMINI_MAX_RETRIES", 0, {
        min: 0,
        integer: true,
      }),
      temperature: readNumberEnv("GEMINI_TEMPERATURE", 0, { min: 0, max: 2 }),
      maxOutputTokens: readNumberEnv("GEMINI_MAX_OUTPUT_TOKENS", 8192, {
        min: 1,
        integer: true,
      }),
      maxInputTokens: readNumberEnv("GEMINI_MAX_INPUT_TOKENS", 100000, {
        min: 1,
        max: 125000,
        integer: true,
      }),
      thinkingLevel: readThinkingLevel(),
      demoOnly: process.env.AI_DEMO_ONLY !== "false",
      quota: {
        requestsPerMinute: readNumberEnv("GEMINI_RPM", 15, {
          min: 1,
          integer: true,
        }),
        tokensPerMinute: readNumberEnv("GEMINI_TPM", 250000, {
          min: 1,
          integer: true,
        }),
        requestsPerDay: readNumberEnv("GEMINI_RPD", 500, {
          min: 1,
          integer: true,
        }),
      },
    };
    const providers = apiKeys.map(
      (apiKey, index) =>
        new GeminiProvider({
          ...sharedConfig,
          apiKey,
          quotaBucket: `gemini-key-${index + 1}`,
        }),
    );
    return providers.length === 1
      ? providers[0]
      : new GeminiKeyPoolProvider(
          providers,
          `${sharedConfig.model}:${providers.length}`,
        );
  }
  throw new AiProviderError(
    "AI_PROVIDER_UNAVAILABLE",
    `Unsupported AI_PROVIDER: ${provider}`,
    false,
  );
}

/** Async factory: DB (SystemSetting) truoc, env fallback. */
export async function getAiProvider(): Promise<AiProvider> {
  const resolved = await resolveAiConfig();
  return buildAiProviderFromConfig({
    provider: resolved.provider ?? process.env.AI_PROVIDER?.trim() ?? null,
    geminiApiKeys:
      resolved.geminiApiKeys.length > 0
        ? resolved.geminiApiKeys
        : readGeminiApiKeysFromEnv(),
    model: resolved.model ?? process.env.GEMINI_MODEL?.trim() ?? null,
    opencodeApiKey: resolved.opencodeApiKey ?? process.env.AI_API_KEY?.trim() ?? null,
  });
}

function readGeminiApiKeysFromEnv(): string[] {
  const configured = process.env.GEMINI_API_KEYS?.trim();
  const legacy = process.env.GEMINI_API_KEY?.trim();
  const values = configured ? configured.split(/[\n,]/) : legacy ? [legacy] : [];
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function readThinkingLevel(): "low" | "medium" | "high" {
  const value = process.env.GEMINI_THINKING_LEVEL ?? "low";
  if (value === "low" || value === "medium" || value === "high") return value;
  throw new AiProviderError(
    "AI_PROVIDER_UNAVAILABLE",
    "GEMINI_THINKING_LEVEL must be low, medium, or high",
    false,
  );
}

function readNumberEnv(
  name: string,
  fallback: number,
  opts: { min: number; max?: number; integer?: boolean },
): number {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  const invalid =
    !Number.isFinite(value) ||
    value < opts.min ||
    (opts.max !== undefined && value > opts.max) ||
    (opts.integer === true && !Number.isInteger(value));
  if (invalid) {
    throw new AiProviderError(
      "AI_PROVIDER_UNAVAILABLE",
      `${name} has an invalid value`,
      false,
    );
  }
  return value;
}
