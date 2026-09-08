// ============================================================================
// AiProvider abstraction (ADR-008 style). MVP: native Google Gemini plus
// FakeProvider for tests; OpenCode Zen remains an optional adapter.
// Provider selection never changes domain/service behavior.
// Provider tra `unknown`; service bat buoc Zod parse + verify evidence.
// ============================================================================
import type { ResumeUnderstanding } from "@/domain/ai-evaluation";

export interface AiProviderMetadata {
  provider: string;
  model: string;
  demoOnly: boolean; // free/demo model -> UI phai hien badge + PII rule
  supportsVision: boolean;
  supportsStrictSchema: boolean;
}

// Evidence unit: text co ID on dinh (parserVersion + content), khong can global
// DB ID. Model chi duoc tham chieu ID nay (anti-hallucination).
export interface EvidenceUnit {
  id: string;
  page: number;
  region?: string;
  text: string;
}

// Field Candidate hien tai de AI biet field nao dang thieu (chi de xuat patch).
export interface CandidateFieldState {
  field:
    | "email"
    | "phone"
    | "location"
    | "linkedinUrl"
    | "githubUrl"
    | "portfolioUrl";
  value: string | null;
}

export interface ResumeUnderstandingInput {
  evidenceUnits: EvidenceUnit[];
  candidateFields: CandidateFieldState[];
  warnings: string[];
}

export interface JobSnapshot {
  title: string;
  department: string | null;
  level: string;
  minYearsExperience: number;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  description: string | null;
  // Phase 6 - JD chi tiet: AI doi chieu CV voi day du yeu cau/ngu canh.
  responsibilities: string | null;
  requirements: string | null;
  benefits: string | null;
  location: string | null;
  workType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  applicationDeadline: string | null; // ISO cho hash deterministic
}

export interface JobEvaluationInput {
  job: JobSnapshot;
  resumeUnderstanding: ResumeUnderstanding; // facts da verify (khong lap raw CV)
  evidenceUnits: EvidenceUnit[];
}

// Input cho transcribeDocument: CV anh (JPG/PNG/WebP) hoac PDF scan (khong co
// text layer). Data la base64 cua file goc; chi gui sang provider ho tro vision.
export interface DocumentTranscriptionInput {
  mimeType: string; // image/jpeg | image/png | image/webp | application/pdf
  dataBase64: string;
  fileName?: string;
}

export interface AiProvider {
  metadata(): AiProviderMetadata;
  understandResume(input: ResumeUnderstandingInput): Promise<unknown>;
  evaluateAgainstJob(input: JobEvaluationInput): Promise<unknown>;
  // Phase 7 - nhap nhanh JD: doc van ban JD thui -> draft co cau truc.
  parseJobDescription(input: { text: string }): Promise<unknown>;
  // "OCR" bang AI: tra ve van ban thuan cua tai lieu anh/scan. Provider khong
  // ho tro vision throw AI_VISION_UNSUPPORTED (parse service xu ly than thien).
  transcribeDocument(input: DocumentTranscriptionInput): Promise<string>;
}

// Error code an toan (DB/UI chi luu code tong quat, khong log raw response/PII).
export type AiErrorCode =
  | "AI_PROVIDER_TIMEOUT"
  | "AI_INVALID_JSON"
  | "AI_SCHEMA_INVALID"
  | "AI_EVIDENCE_INVALID"
  | "AI_RATE_LIMITED"
  | "AI_INPUT_TOO_LARGE"
  | "AI_VISION_UNSUPPORTED"
  | "AI_PROVIDER_UNAVAILABLE";

export class AiProviderError extends Error {
  constructor(
    public readonly code: AiErrorCode,
    message: string,
    public readonly retryable: boolean = false,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}
