import { AiProviderError } from "@/infrastructure/ai/ai-provider";

export interface GeminiQuotaConfig {
  requestsPerMinute: number;
  tokensPerMinute: number;
  requestsPerDay: number;
}

interface UsageEvent {
  at: number;
  tokens: number;
}

interface GeminiQuotaState {
  events: UsageEvent[];
}

const globalQuota = globalThis as typeof globalThis & {
  __hirelensGeminiQuota?: Record<string, GeminiQuotaState>;
};

export class GeminiRateLimiter {
  private readonly state: GeminiQuotaState;

  constructor(
    private readonly config: GeminiQuotaConfig,
    bucketId = "default",
  ) {
    const buckets = globalQuota.__hirelensGeminiQuota ?? {};
    this.state = buckets[bucketId] ?? { events: [] };
    buckets[bucketId] = this.state;
    globalQuota.__hirelensGeminiQuota = buckets;
  }

  reserve(estimatedTokens: number, now = Date.now()): void {
    const minuteAgo = now - 60_000;
    const dayAgo = now - 86_400_000;
    this.state.events = this.state.events.filter((event) => event.at > dayAgo);

    const minuteEvents = this.state.events.filter(
      (event) => event.at > minuteAgo,
    );
    if (minuteEvents.length >= this.config.requestsPerMinute) {
      throw quotaError("GEMINI_RPM_LIMIT");
    }
    const minuteTokens = minuteEvents.reduce(
      (sum, event) => sum + event.tokens,
      0,
    );
    if (minuteTokens + estimatedTokens > this.config.tokensPerMinute) {
      throw quotaError("GEMINI_TPM_LIMIT");
    }
    if (this.state.events.length >= this.config.requestsPerDay) {
      throw quotaError("GEMINI_RPD_LIMIT");
    }
    this.state.events.push({ at: now, tokens: estimatedTokens });
  }

  static resetForTests(): void {
    globalQuota.__hirelensGeminiQuota = {};
  }
}

function quotaError(reason: string): AiProviderError {
  return new AiProviderError("AI_RATE_LIMITED", reason, false);
}
