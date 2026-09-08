// ============================================================================
// FakeAiProvider - deterministic, cho tests va dev khong can API key.
// Luon tham chieu evidence ID co that trong input de evidence validation pass.
// Co the cau hinh loi/evidence sai qua options de test cac nhanh loi.
// Source: .docs/PHASE_4_DEEPSEEK_DESIGN.md Sec 4.
// ============================================================================
import type {
  AiProvider,
  AiProviderMetadata,
  DocumentTranscriptionInput,
  EvidenceUnit,
  JobEvaluationInput,
  ResumeUnderstandingInput,
} from "@/infrastructure/ai/ai-provider";
import { AiProviderError, type AiErrorCode } from "@/infrastructure/ai/ai-provider";
import type { ModelEvaluation, ResumeUnderstanding } from "@/domain/ai-evaluation";

export interface FakeAiProviderOptions {
  understanding?: Partial<ResumeUnderstanding>;
  evaluation?: Partial<ModelEvaluation>;
  failUnderstand?: AiErrorCode | null;
  failEvaluate?: AiErrorCode | null;
  invalidEvidence?: boolean; // tham chieu sourceIds khong ton tai
  transcription?: string; // text tra ve cho transcribeDocument (test OCR path)
  failTranscribe?: AiErrorCode | null;
  jdParse?: Record<string, unknown>; // override draft JD cho test nhap nhanh
  failJdParse?: AiErrorCode | null;
}

function ref(unit: EvidenceUnit, invalid: boolean) {
  return {
    sourceIds: invalid ? ["missing-id-xyz"] : [unit.id],
    excerpt: unit.text.slice(0, 200),
  };
}

export class FakeAiProvider implements AiProvider {
  constructor(private readonly opts: FakeAiProviderOptions = {}) {}

  metadata(): AiProviderMetadata {
    return {
      provider: "fake",
      model: "fake-deterministic",
      demoOnly: true,
      supportsVision: true, // fake ho tro de test pipeline CV anh end-to-end
      supportsStrictSchema: false,
    };
  }

  async transcribeDocument(input: DocumentTranscriptionInput): Promise<string> {
    if (this.opts.failTranscribe) {
      throw new AiProviderError(
        this.opts.failTranscribe,
        `fake fail: ${this.opts.failTranscribe}`,
      );
    }
    if (this.opts.transcription !== undefined) return this.opts.transcription;
    return [
      "NGUYEN VAN A (fake transcription)",
      "Email: a@test.dev",
      "Phone: 0912 345 678",
      `Source: ${input.mimeType}`,
    ].join("\n");
  }

  // Phase 7 - nhap nhanh JD: draft mac dinh deterministic, co the override.
  async parseJobDescription(input: { text: string }): Promise<unknown> {
    if (this.opts.failJdParse) {
      throw new AiProviderError(this.opts.failJdParse, "fake fail: jdParse");
    }
    const base = {
      title: input.text.slice(0, 60).trim() || null,
      department: null,
      level: "FRESHER",
      responsibilities: null,
      requirements: null,
      benefits: null,
      location: null,
      workType: "AT_OFFICE",
      salaryMin: null,
      salaryMax: null,
      applicationDeadline: null,
      requiredSkills: [] as string[],
      niceToHaveSkills: [] as string[],
      minYearsExperience: null,
      warnings: [],
    };
    return { ...base, ...(this.opts.jdParse ?? {}) };
  }

  async understandResume(input: ResumeUnderstandingInput): Promise<unknown> {
    if (this.opts.failUnderstand) {
      throw new AiProviderError(this.opts.failUnderstand, `fake fail: ${this.opts.failUnderstand}`);
    }
    const units = input.evidenceUnits;
    const invalid = this.opts.invalidEvidence ?? false;
    const base: ResumeUnderstanding = {
      candidatePatches: [],
      headline: units[0] ? units[0].text.slice(0, 300) : null,
      skills: units.slice(0, 3).map((u) => ({
        name: u.text.slice(0, 100),
        evidence: [ref(u, invalid)],
      })),
      education: [],
      experience: [],
      projects: [],
      languages: [],
      warnings: [],
    };
    return { ...base, ...this.opts.understanding };
  }

  async evaluateAgainstJob(input: JobEvaluationInput): Promise<unknown> {
    if (this.opts.failEvaluate) {
      throw new AiProviderError(this.opts.failEvaluate, `fake fail: ${this.opts.failEvaluate}`);
    }
    const invalid = this.opts.invalidEvidence ?? false;
    const unit = input.evidenceUnits[0];
    const base: ModelEvaluation = {
      summary: "Fake evaluation summary (deterministic).",
      criteria: [
        { key: "requiredSkills", score: 70, explanation: "Fake", evidence: unit ? [ref(unit, invalid)] : [] },
        { key: "experience", score: 70, explanation: "Fake", evidence: [] },
        { key: "projects", score: 70, explanation: "Fake", evidence: [] },
        { key: "education", score: 70, explanation: "Fake", evidence: [] },
        { key: "niceToHave", score: 70, explanation: "Fake", evidence: [] },
        { key: "evidenceQuality", score: 70, explanation: "Fake", evidence: [] },
      ],
      matchedRequirements: [],
      missingRequirements: [],
      strengths: [],
      concerns: [],
      interviewQuestions: [],
      warnings: [],
    };
    return { ...base, ...this.opts.evaluation };
  }
}
