// ============================================================================
// Durable queue domain contract (Phase 5.2). Pure functions + Zod schemas.
// - Payload hay doi qua QueueJobType; runner chi mo payload no co handler.
// - Idempotency key: deterministic theo loai task de enqueue create-or-reuse.
//   Reparse doi content -> signature doi -> EVALUATE key moi -> chay lai.
// - Backoff: capped exponential, deterministic (de test), khong cung cap jitter.
// Retryable codes: chi transient failure duoc retry; permanent -> FAILED.
// ============================================================================
import { createHash } from "node:crypto";
import { z } from "zod";

export const ParseResumePayloadSchema = z.object({
  applicationId: z.string().min(1),
});
export type ParseResumePayload = z.infer<typeof ParseResumePayloadSchema>;

export const EvaluateApplicationPayloadSchema = z.object({
  applicationId: z.string().min(1),
});
export type EvaluateApplicationPayload = z.infer<
  typeof EvaluateApplicationPayloadSchema
>;

// Payload schemas are stable across API enqueue and worker execution.
export const ProcessInboundEmailPayloadSchema = z.object({
  inboundEmailId: z.string().min(1),
});
export type ProcessInboundEmailPayload = z.infer<
  typeof ProcessInboundEmailPayloadSchema
>;

export const SendOutboundEmailPayloadSchema = z.object({
  outboundEmailAttemptId: z.string().min(1),
});
export type SendOutboundEmailPayload = z.infer<
  typeof SendOutboundEmailPayloadSchema
>;

export type JobPayload =
  | ParseResumePayload
  | EvaluateApplicationPayload
  | ProcessInboundEmailPayload
  | SendOutboundEmailPayload;

export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_RETRY_BASE_MS = 1_000;
export const DEFAULT_RETRY_MAX_MS = 5 * 60_000;
export const DEFAULT_LOCK_TIMEOUT_MS = 3 * 60_000;
export const DEFAULT_DRAIN_BATCH = 5;
export const DEFAULT_DRAIN_CONCURRENCY = 2;

// ---------------------------------------------------------------------------
// Idempotency keys
// ---------------------------------------------------------------------------

export function parseResumeJobKey(applicationId: string): string {
  return `parse-resume:${applicationId}`;
}

// Structural view cua job + artifact duoc dung de tinh queue-level signature.
export interface QueueJobLike {
  title?: unknown;
  department?: unknown;
  level?: unknown;
  minYearsExperience?: unknown;
  requiredSkills?: unknown;
  niceToHaveSkills?: unknown;
  description?: unknown;
  responsibilities?: unknown;
  requirements?: unknown;
  benefits?: unknown;
  location?: unknown;
  workType?: unknown;
  salaryMin?: unknown;
  salaryMax?: unknown;
  applicationDeadline?: unknown;
}
export interface QueueArtifactLike {
  parserVersion?: unknown;
  schemaVersion?: unknown;
  displayText?: unknown;
  blocks?: Array<{ id?: unknown; page?: unknown; text?: unknown }>;
  warnings?: unknown;
}

// Cung { job, artifact } -> cung signature -> cung EVALUATE idempotency key.
// Reparse (content doi) -> signature doi -> key moi -> evaluation chay lai.
// Provider/model KHONG dua vao key de enqueue khong phu thuoc cau hinh AI.
export function resumeEvaluationSignature(
  job?: QueueJobLike | null,
  artifact?: QueueArtifactLike | null,
): string {
  const canonical = JSON.stringify({
    job: job
      ? {
          title: job.title ?? null,
          department: job.department ?? null,
          level: job.level ?? null,
          minYearsExperience: job.minYearsExperience ?? null,
          requiredSkills: job.requiredSkills ?? [],
          niceToHaveSkills: job.niceToHaveSkills ?? [],
          description: job.description ?? null,
          responsibilities: job.responsibilities ?? null,
          requirements: job.requirements ?? null,
          benefits: job.benefits ?? null,
          location: job.location ?? null,
          workType: job.workType ?? null,
          salaryMin: job.salaryMin ?? null,
          salaryMax: job.salaryMax ?? null,
          applicationDeadline:
            job.applicationDeadline instanceof Date
              ? job.applicationDeadline.toISOString()
              : (job.applicationDeadline ?? null),
        }
      : null,
    artifact: artifact
      ? {
          parserVersion: artifact.parserVersion ?? null,
          schemaVersion: artifact.schemaVersion ?? null,
          displayText: artifact.displayText ?? null,
          blocks: (artifact.blocks ?? []).map((b) => ({
            id: b.id ?? null,
            page: b.page ?? null,
            text: b.text ?? null,
          })),
          warnings: artifact.warnings ?? [],
        }
      : null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function evaluateApplicationJobKey(
  applicationId: string,
  signature: string,
): string {
  return `evaluate-application:${applicationId}:${signature}`;
}

export function processInboundEmailJobKey(inboundEmailId: string): string {
  return `process-inbound-email:${inboundEmailId}`;
}

// Phase 5.5: one durable send job per confirmed OutboundEmail snapshot. The
// OutboundEmail unique (applicationId, templateType) + this key together make
// confirm idempotent under repeated/concurrent requests.
export function outboundSendJobKey(outboundEmailId: string): string {
  return `send-outbound-email:${outboundEmailId}`;
}

// ---------------------------------------------------------------------------
// Retry policy
// ---------------------------------------------------------------------------

// Capped exponential backoff: base * 2^(attempt-1), cap maxMs. Deterministic.
// attempt bat dau tu 1 (lan claim da increment attempts).
export function computeRetryDelayMs(
  attempt: number,
  baseMs = DEFAULT_RETRY_BASE_MS,
  maxMs = DEFAULT_RETRY_MAX_MS,
): number {
  const n = Math.max(1, Math.floor(attempt));
  return Math.min(maxMs, baseMs * 2 ** (n - 1));
}

const RETRYABLE_ERROR_CODES = new Set<string>([
  // AI provider transient
  "AI_PROVIDER_TIMEOUT",
  "AI_PROVIDER_UNAVAILABLE",
  "AI_RATE_LIMITED",
  "AI_INVALID_JSON",
  "EVALUATION_IN_PROGRESS",
  // Parse/storage transient
  "PARSE_STORE_FAILED",
  "RESUME_FILE_MISSING",
  "INBOUND_STORAGE_FAILED",
  // Outbound email transient (provider rate-limit / 5xx / network)
  "GMAIL_RATE_LIMITED",
  "GMAIL_PROVIDER_UNAVAILABLE",
  "OUTBOUND_PROVIDER_UNAVAILABLE",
  "OUTBOUND_RATE_LIMITED",
]);

// Permanent codes (khong retry): AI_SCHEMA_INVALID, AI_EVIDENCE_INVALID,
// AI_INPUT_TOO_LARGE, PARSE_EMPTY, PARSE_FAILED, PARSE_NOT_READY,
// RESUME_NOT_FOUND, EVALUATION_ON_HR_DECISION, HANDLER_NOT_IMPLEMENTED...

export function isRetryableJobError(
  error: string | null | undefined,
): boolean {
  if (!error) return false;
  return RETRYABLE_ERROR_CODES.has(error);
}
