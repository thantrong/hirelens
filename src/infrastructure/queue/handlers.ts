// ============================================================================
// Queue handlers (Phase 5.2/5.5). Moi handler chi wrap service internal path
// (khong scope theo user) va tra loi HandlerResult de runner quyet
// complete/retry/fail. Parse success phai enqueue evaluation; outbound email
// chi duoc xu ly va GUI SAU khi HR confirm (ly do enqueue tu service).
// ============================================================================
import { parseResumeInternal } from "@/services/parse.service";
import { runEvaluationInternal } from "@/services/evaluation.service";
import { processInboundEmailInternal } from "@/services/inbound-email.service";
import { sendOutboundEmailInternal } from "@/services/outbound-email.service";
import { enqueueAiEvaluation } from "@/infrastructure/queue/job-queue";
import {
  isRetryableJobError,
  ParseResumePayloadSchema,
  EvaluateApplicationPayloadSchema,
  ProcessInboundEmailPayloadSchema,
  SendOutboundEmailPayloadSchema,
} from "@/domain/jobs";
import type { JobHandler } from "@/infrastructure/queue/job-runner";

// Service internal path co the throw cho dieu kien PERMANENT (vd app khong ton
// tai, parse khong cho phep o status hien tai, ...). Neu throw mot code da biet
// (retryable) -> retry; neu la permanent -> FAILED ngay (khong retry vo han).
function classify(e: unknown): { error: string; retryable: boolean } {
  const error = e instanceof Error ? e.message : "UNKNOWN_ERROR";
  return { error, retryable: isRetryableJobError(error) };
}

export const runParseResumeJob: JobHandler = async (job) => {
  const payload = ParseResumePayloadSchema.parse(job.payload);
  let result;
  try {
    result = await parseResumeInternal(payload.applicationId);
  } catch (e) {
    return { ok: false, ...classify(e) };
  }
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      retryable: isRetryableJobError(result.error),
    };
  }
  // Parse success -> enqueue evaluation durably (dedup theo resume content).
  await enqueueAiEvaluation(payload.applicationId);
  return { ok: true };
};

export const runEvaluateApplicationJob: JobHandler = async (job) => {
  const payload = EvaluateApplicationPayloadSchema.parse(job.payload);
  let result;
  try {
    result = await runEvaluationInternal(payload.applicationId);
  } catch (e) {
    return { ok: false, ...classify(e) };
  }
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      retryable: isRetryableJobError(result.error),
    };
  }
  if (result.status === "RUNNING") {
    return {
      ok: false,
      error: "EVALUATION_IN_PROGRESS",
      retryable: true,
    };
  }
  return { ok: true };
};

export const runProcessInboundEmailJob: JobHandler = async (job) => {
  const payload = ProcessInboundEmailPayloadSchema.parse(job.payload);
  try {
    const result = await processInboundEmailInternal(payload.inboundEmailId);
    if (result.ok) return { ok: true };
    return {
      ok: false,
      error: result.error,
      retryable: isRetryableJobError(result.error),
    };
  } catch (error) {
    return { ok: false, ...classify(error) };
  }
};

// Phase 5.5: gui qua durable queue CHI sau khi HR confirm (service ghi snapshot
// + enqueue atomically). Temporary provider failures (rate limit/5xx/network)
// -> retry; permanent (invalid recipient/auth/business-state) -> FAILED ngay.
export const runSendOutboundEmailJob: JobHandler = async (job) => {
  const payload = SendOutboundEmailPayloadSchema.parse(job.payload);
  try {
    const result = await sendOutboundEmailInternal(payload.outboundEmailAttemptId, {
      attempts: job.attempts,
      isLastAttempt: job.attempts >= job.maxAttempts,
    });
    if (result.ok) return { ok: true };
    return { ok: false, error: result.error, retryable: result.retryable };
  } catch (error) {
    return { ok: false, ...classify(error) };
  }
};
