// ADR-008: Queue abstraction - DURABLE database-backed queue (Phase 5.2).
// `enqueue*` KHONG chay handler inline nua. No chi create-or-reuse mot durable
// QueueJob row (idempotency key dedup); worker/drain claim va xu ly sau.
// Neu process terminate -> row con PENDING/RUNNING, co the recover.
import { prisma } from "@/lib/prisma";
import { enqueueJob } from "@/infrastructure/queue/job.repository";
import { Prisma } from "@/generated/prisma/client";
import type { QueueJob as QueueJobRow } from "@/generated/prisma/client";
import type { ResumeParseArtifact } from "@/domain/ai-evaluation";
import {
  evaluateApplicationJobKey,
  outboundSendJobKey,
  parseResumeJobKey,
  processInboundEmailJobKey,
  resumeEvaluationSignature,
} from "@/domain/jobs";

// Enqueue parse: durable row. Idempotency key = application (ResumeFile la 1:1
// voi Application nen parse task duy nhat theo app). Tra row da luu (reuse neu
// PENDING/RUNNING/SUCCEEDED).
export async function enqueueResumeParse(
  applicationId: string,
): Promise<QueueJobRow> {
  return enqueueJob({
    type: "PARSE_RESUME",
    payload: { applicationId },
    idempotencyKey: parseResumeJobKey(applicationId),
  });
}

// Enqueue evaluation: durable row. Idempotency key theo job + resume content
// (resumeEvaluationSignature) nen reparse doi content -> key moi -> chay lai,
// con cung content -> reuse row cu (khong enqueue trung).
export async function enqueueAiEvaluation(
  applicationId: string,
): Promise<QueueJobRow> {
  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    select: {
      job: {
        select: {
          title: true,
          department: true,
          level: true,
          minYearsExperience: true,
          requiredSkills: true,
          niceToHaveSkills: true,
          description: true,
        },
      },
      resumeFile: { select: { parseStatus: true, parseArtifact: true } },
    },
  });
  const artifact =
    app?.resumeFile?.parseStatus === "SUCCESS"
      ? (app.resumeFile.parseArtifact as unknown as ResumeParseArtifact | null)
      : null;
  const signature = resumeEvaluationSignature(app?.job ?? null, artifact);
  return enqueueJob({
    type: "EVALUATE_APPLICATION",
    payload: { applicationId },
    idempotencyKey: evaluateApplicationJobKey(applicationId, signature),
  });
}

export async function enqueueProcessInboundEmail(
  inboundEmailId: string,
  tx?: Prisma.TransactionClient,
): Promise<QueueJobRow> {
  return enqueueJob({
    type: "PROCESS_INBOUND_EMAIL",
    payload: { inboundEmailId },
    idempotencyKey: processInboundEmailJobKey(inboundEmailId),
    tx,
  });
}

// Phase 5.5: enqueue durable send job cho mot confirmed OutboundEmail snapshot.
// Idempotency key theo outboundEmailId (create-or-reuse trong enqueueJob): xac
// nhan lai khong tao send job thu hai. Confirm persist snapshot + job atomically.
export async function enqueueSendOutboundEmail(
  outboundEmailId: string,
  tx?: Prisma.TransactionClient,
): Promise<QueueJobRow> {
  return enqueueJob({
    type: "SEND_OUTBOUND_EMAIL",
    payload: { outboundEmailAttemptId: outboundEmailId },
    idempotencyKey: outboundSendJobKey(outboundEmailId),
    tx,
  });
}
