import type {
  AiProvider,
  AiProviderMetadata,
  DocumentTranscriptionInput,
  JobEvaluationInput,
  ResumeUnderstandingInput,
} from "@/infrastructure/ai/ai-provider";
import { AiProviderError } from "@/infrastructure/ai/ai-provider";

interface PoolState {
  nextIndex: number;
}

const globalPool = globalThis as typeof globalThis & {
  __hirelensGeminiPool?: Record<string, PoolState>;
};

export class GeminiKeyPoolProvider implements AiProvider {
  private readonly state: PoolState;

  constructor(
    private readonly providers: AiProvider[],
    poolId = "default",
  ) {
    if (providers.length === 0) throw new Error("GEMINI_KEY_POOL_EMPTY");
    const pools = globalPool.__hirelensGeminiPool ?? {};
    this.state = pools[poolId] ?? { nextIndex: 0 };
    pools[poolId] = this.state;
    globalPool.__hirelensGeminiPool = pools;
  }

  metadata(): AiProviderMetadata {
    return this.providers[0].metadata();
  }

  understandResume(input: ResumeUnderstandingInput): Promise<unknown> {
    return this.run((provider) => provider.understandResume(input));
  }

  evaluateAgainstJob(input: JobEvaluationInput): Promise<unknown> {
    return this.run((provider) => provider.evaluateAgainstJob(input));
  }

  transcribeDocument(input: DocumentTranscriptionInput): Promise<string> {
    return this.run((provider) => provider.transcribeDocument(input));
  }

  parseJobDescription(input: { text: string }): Promise<unknown> {
    return this.run((provider) => provider.parseJobDescription(input));
  }

  private async run<T>(call: (provider: AiProvider) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < this.providers.length; attempt += 1) {
      const index = this.state.nextIndex % this.providers.length;
      this.state.nextIndex = (index + 1) % this.providers.length;
      try {
        return await call(this.providers[index]);
      } catch (error) {
        lastError = error;
        if (!canTryAnotherKey(error)) throw error;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new AiProviderError(
          "AI_PROVIDER_UNAVAILABLE",
          "All Gemini keys are unavailable",
          false,
        );
  }

  static resetForTests(): void {
    globalPool.__hirelensGeminiPool = {};
  }
}

function canTryAnotherKey(error: unknown): boolean {
  return (
    error instanceof AiProviderError &&
    (error.code === "AI_RATE_LIMITED" ||
      error.code === "AI_PROVIDER_UNAVAILABLE")
  );
}
