// ============================================================================
// Outbound recruitment email service (Phase 5.5).
// - AI khong bao gio gui/draft email. Chi action HR authenticated tu detail
//   page xac nhan; mo sent job chi chay qua durable queue (SEND_OUTBOUND_EMAIL).
// - Preview: validate ownership + candidate email + current status, render
//   deterministic template, KHONG persist send attempt.
// - Confirm: revalidate moi business rule server-side, snapshot recipient/
//   sender/subject/body/template type+version/application/confirmer/time, roi
//   persist snapshot + durable job ATOMICALLY, roi schedule local drain.
// - Idempotent: unique (applicationId, templateType) + send job key.
// ============================================================================
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { Prisma, type OutboundEmail } from "@/generated/prisma/client";
import type { AuthContext } from "@/services/job.service";
import {
  DEFAULT_EMAIL_TEMPLATES,
  renderEmailTemplate,
  SendOutboundEmailInputSchema,
  TEMPLATE_TYPE_TO_STATUS,
  type EmailTemplateDef,
} from "@/domain/outbound-email";
import { type EmailTemplateType } from "@/domain/enums";
import { getOutboundEmailProvider } from "@/infrastructure/outbound";
import {
  OutboundProviderError,
  type OutboundEmailProvider,
} from "@/infrastructure/outbound/outbound-provider";
import { enqueueSendOutboundEmail } from "@/infrastructure/queue/job-queue";
import { scheduleLocalDrain } from "@/infrastructure/queue/job-runner";
import {
  resolveRecruiterEmailIdentity,
  resolveRecruiterEmailTemplate,
} from "@/services/email-settings.service";
import {
  resolveCompanyName as resolveCompanyNameSetting,
  resolveGmailSendFrom,
} from "@/services/system-settings.service";

export interface EmailPreview {
  type: EmailTemplateType;
  templateName: string;
  templateVersion: number;
  recipient: string;
  sender: string | null;
  subject: string;
  body: string;
}

export interface ConfirmResult {
  email: OutboundEmail;
  queueJob: Awaited<ReturnType<typeof enqueueSendOutboundEmail>>;
}

function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code?: unknown }).code === "P2002"
  );
}

// ---------------------------------------------------------------------------
// Config resolution (server-side only; never exposed to browser as secrets)
// ---------------------------------------------------------------------------

// Nguoi gui: SystemSetting (DB) truoc, fallback GMAIL_SEND_FROM ->
// GMAIL_MAILBOX_ADDRESS (dung chung OAuth config voi inbound intake).
export async function resolveOutboundSender(): Promise<string | null> {
  return resolveGmailSendFrom();
}

export async function resolveCompanyName(): Promise<string> {
  return resolveCompanyNameSetting();
}

function validEmail(value: string | null | undefined): value is string {
  return (
    typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );
}

// ---------------------------------------------------------------------------
// Default template seeding (deterministic code seed, idempotent upsert)
// ---------------------------------------------------------------------------

export function ensureDefaultEmailTemplates(
  tx: Prisma.TransactionClient = prisma,
): Promise<EmailTemplateDef[]> {
  return Promise.all(
    (Object.keys(DEFAULT_EMAIL_TEMPLATES) as EmailTemplateType[]).map(
      async (type) => {
        const def = DEFAULT_EMAIL_TEMPLATES[type];
        await tx.emailTemplate.upsert({
          where: { type_version: { type, version: def.version } },
          update: { active: true },
          create: {
            type,
            name: def.name,
            version: def.version,
            subjectTemplate: def.subjectTemplate,
            bodyTemplate: def.bodyTemplate,
            active: true,
          },
        });
        return def;
      },
    ),
  );
}

// ---------------------------------------------------------------------------
// Ownership + status guard (shared by preview/confirm/list)
// ---------------------------------------------------------------------------

async function loadApplicationForUser(appId: string, user: AuthContext) {
  const app = await prisma.application.findUnique({
    where: { id: appId },
    include: { candidate: true, job: true },
  });
  if (!app) throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) {
    throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  }
  return app;
}

// ---------------------------------------------------------------------------
// Preview (read-only: khong persist send attempt, khong enqueue)
// ---------------------------------------------------------------------------

export async function previewRecruitmentEmail(
  appId: string,
  user: AuthContext,
  input: unknown,
): Promise<EmailPreview> {
  const data = SendOutboundEmailInputSchema.parse(input);
  const app = await loadApplicationForUser(appId, user);

  const expected = TEMPLATE_TYPE_TO_STATUS[data.type];
  if (app.status !== expected) {
    throw new Error("EMAIL_NOT_ALLOWED_FOR_STATUS");
  }
  if (!validEmail(app.candidate.email)) {
    throw new Error("CANDIDATE_EMAIL_REQUIRED");
  }

  const [template, identity] = await Promise.all([
    resolveRecruiterEmailTemplate(app.job.createdById, data.type),
    resolveRecruiterEmailIdentity(app.job.createdById),
  ]);
  const { subject, body } = renderEmailTemplate(template, {
    candidateName: app.candidate.fullName || "Ứng viên",
    candidateEmail: app.candidate.email,
    jobTitle: app.job.title,
    companyName: identity.companyName,
  });

  return {
    type: data.type,
    templateName: template.name,
    templateVersion: template.version,
    recipient: app.candidate.email,
    sender: identity.senderEmail || null,
    subject,
    body,
  };
}

// ---------------------------------------------------------------------------
// Confirm (explicit second step, revalidates + persists snapshot + job atomically)
// ---------------------------------------------------------------------------

export async function confirmRecruitmentEmail(
  appId: string,
  user: AuthContext,
  input: unknown,
): Promise<ConfirmResult> {
  const data = SendOutboundEmailInputSchema.parse(input);
  if (data.confirmed !== true) throw new Error("EMAIL_CONFIRMATION_REQUIRED");

  const app = await loadApplicationForUser(appId, user);
  const expected = TEMPLATE_TYPE_TO_STATUS[data.type];
  if (app.status !== expected) throw new Error("EMAIL_NOT_ALLOWED_FOR_STATUS");
  if (!validEmail(app.candidate.email)) throw new Error("CANDIDATE_EMAIL_REQUIRED");

  const identity = await resolveRecruiterEmailIdentity(app.job.createdById);
  const sender = identity.senderEmail;
  if (!sender) throw new Error("EMAIL_SENDER_UNCONFIGURED");
  if (!validEmail(sender)) throw new Error("EMAIL_SENDER_INVALID");

  const template = await resolveRecruiterEmailTemplate(
    app.job.createdById,
    data.type,
  );
  const { subject, body } = renderEmailTemplate(template, {
    candidateName: app.candidate.fullName || "Ứng viên",
    candidateEmail: app.candidate.email,
    jobTitle: app.job.title,
    companyName: identity.companyName,
  });

  // Pre-check before create: sequential duplicate confirm khong bao gio cham
  // unique constraint (Postgres se ABORT ca transaction sau P2002, nen khong
  // the catch-va-doc ben trong transaction). Race that ca -> P2002 ngoai -> doc
  // lai row + enqueue trong transaction rieng.
  try {
    return await runConfirmTransaction(app, data, template, subject, body, sender, user);
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    return await runConfirmTransaction(app, data, template, subject, body, sender, user, true);
  } finally {
    // Best-effort local drain cho demo (job da duoc ghi durable).
    scheduleLocalDrain();
  }
}

async function runConfirmTransaction(
  app: { id: string; candidate: { email: string | null } },
  data: { type: EmailTemplateType },
  template: { version: number },
  subject: string,
  body: string,
  sender: string,
  user: AuthContext,
  reuseExisting = false,
): Promise<ConfirmResult> {
  return prisma.$transaction(async (tx) => {
    await ensureDefaultEmailTemplates(tx);
    const existing = await tx.outboundEmail.findUnique({
      where: {
        applicationId_templateType: {
          applicationId: app.id,
          templateType: data.type,
        },
      },
    });
    if (existing) {
      const queueJob = await enqueueSendOutboundEmail(existing.id, tx);
      return { email: existing, queueJob };
    }
    if (reuseExisting) {
      throw new Error("OUTBOUND_ALREADY_FAILED");
    }
    const email = await tx.outboundEmail.create({
      data: {
        applicationId: app.id,
        templateType: data.type,
        templateVersion: template.version,
        recipient: app.candidate.email!,
        sender,
        subject,
        body,
        status: "QUEUED",
        confirmedById: user.id,
        confirmedAt: new Date(),
      },
    });
    const queueJob = await enqueueSendOutboundEmail(email.id, tx);
    return { email, queueJob };
  });
}

// ---------------------------------------------------------------------------
// Communication history (read-only, scoped)
// ---------------------------------------------------------------------------

export async function listOutboundEmailsForUser(
  appId: string,
  user: AuthContext,
): Promise<OutboundEmail[]> {
  await loadApplicationForUser(appId, user);
  return prisma.outboundEmail.findMany({
    where: { applicationId: appId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

// ---------------------------------------------------------------------------
// Phase 7 - Danh sach toan bo mail da gui (trang /emails) co phan trang,
// loc trang thai, tim kiem; RBAC: RECRUITER chi thay mail cua ho so thuoc
// tin minh tao, ADMIN thay tat ca.
// ---------------------------------------------------------------------------
export const OutboundEmailListQuerySchema = z.object({
  status: z.enum(["QUEUED", "SENDING", "SENT", "FAILED"]).optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type OutboundEmailListQuery = z.infer<typeof OutboundEmailListQuerySchema>;

export const OUTBOUND_LIST_PAGE_SIZE = 20;

export interface OutboundEmailListItem {
  id: string;
  applicationId: string;
  templateType: string;
  recipient: string;
  sender: string;
  subject: string;
  body: string;
  status: string;
  providerMessageId: string | null;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  failedAt: string | null;
  createdAt: string;
  candidateName: string;
  jobTitle: string;
}

// Phase 7 - gui lai mail that bai (tu trang /emails). Semantics an toan:
// - SENT: khong lam gi (chong trung thu).
// - SENDING: tu choi (khong xac dinh mail da toi Gmail chua -> trung lap).
// - FAILED: reset ve QUEUED (co guard where status=FAILED) roi dung lai
//   sendOutboundEmailInternal (tang attempts, ghi audit nhu queue worker).
// - QUEUED: chi goi lai internal send.
export async function retryOutboundEmailForUser(
  emailId: string,
  user: AuthContext,
  options: { provider?: OutboundEmailProvider } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = await prisma.outboundEmail.findUnique({
    where: { id: emailId },
    select: { id: true, applicationId: true, status: true },
  });
  if (!email) throw new Error("OUTBOUND_EMAIL_NOT_FOUND");
  await loadApplicationForUser(email.applicationId, user); // RBAC

  if (email.status === "SENT") throw new Error("OUTBOUND_ALREADY_SENT");
  if (email.status === "SENDING") throw new Error("OUTBOUND_DELIVERY_UNCERTAIN");

  if (email.status === "FAILED") {
    const updated = await prisma.outboundEmail.updateMany({
      where: { id: email.id, status: "FAILED" }, // guard race: ai do da retry
      data: { status: "QUEUED", failedAt: null },
    });
    if (updated.count === 0) throw new Error("OUTBOUND_ALREADY_RETRYING");
  }

  const result = await sendOutboundEmailInternal(email.id, {
    provider: options.provider,
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export async function listAllOutboundEmailsForUser(
  user: AuthContext,
  query: OutboundEmailListQuery,
): Promise<{
  items: OutboundEmailListItem[];
  total: number;
  page: number;
  pageSize: number;
}> {
  const where: Prisma.OutboundEmailWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.q) {
    where.OR = [
      { recipient: { contains: query.q, mode: "insensitive" } },
      { subject: { contains: query.q, mode: "insensitive" } },
    ];
  }
  if (user.role !== "ADMIN") {
    where.application = { job: { createdById: user.id } };
  }

  const pageSize = OUTBOUND_LIST_PAGE_SIZE;
  const [rows, total] = await Promise.all([
    prisma.outboundEmail.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * pageSize,
      take: pageSize,
      include: {
        application: {
          select: {
            candidate: { select: { fullName: true } },
            job: { select: { title: true } },
          },
        },
      },
    }),
    prisma.outboundEmail.count({ where }),
  ]);

  return {
    items: rows.map((e) => ({
      id: e.id,
      applicationId: e.applicationId,
      templateType: e.templateType,
      recipient: e.recipient,
      sender: e.sender,
      subject: e.subject,
      body: e.body,
      status: e.status,
      providerMessageId: e.providerMessageId,
      attempts: e.attempts,
      lastError: e.lastError,
      sentAt: e.sentAt?.toISOString() ?? null,
      failedAt: e.failedAt?.toISOString() ?? null,
      createdAt: e.createdAt.toISOString(),
      candidateName: e.application.candidate.fullName,
      jobTitle: e.application.job.title,
    })),
    total,
    page: query.page,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// Internal send path (CHI goi tu queue worker). Khong phai public route.
// ---------------------------------------------------------------------------

export interface SendOutboundEmailOptions {
  provider?: OutboundEmailProvider;
  attempts?: number;
  isLastAttempt?: boolean;
  now?: Date;
}

export type SendOutboundEmailResult =
  | { ok: true }
  | { ok: false; error: string; retryable: boolean };

function shortError(error: unknown): string {
  return (error instanceof Error ? error.message : "UNKNOWN_ERROR").slice(0, 500);
}

export async function sendOutboundEmailInternal(
  outboundEmailId: string,
  options: SendOutboundEmailOptions = {},
): Promise<SendOutboundEmailResult> {
  const now = options.now ?? new Date();
  const email = await prisma.outboundEmail.findUnique({
    where: { id: outboundEmailId },
  });
  if (!email) return { ok: false, error: "OUTBOUND_EMAIL_NOT_FOUND", retryable: false };
  // Idempotent re-run: khong gui lai mail da SENT.
  if (email.status === "SENT") return { ok: true };
  // Trang thai da FAILED (permanent) dung he thong retry tiep.
  if (email.status === "FAILED") {
    return {
      ok: false,
      error: email.lastError ?? "OUTBOUND_ALREADY_FAILED",
      retryable: false,
    };
  }
  if (email.status === "SENDING") {
    // The previous worker may have reached Gmail before it crashed. Retrying
    // automatically could send a duplicate candidate email, so leave an
    // explicit audit state for HR/operations to reconcile.
    return markFailure(email.id, "OUTBOUND_DELIVERY_UNCERTAIN", {
      retryable: false,
      now,
      attempts: email.attempts,
    });
  }

  const attempts = options.attempts ?? email.attempts + 1;
  await prisma.outboundEmail.update({
    where: { id: email.id },
    data: { status: "SENDING", attempts, lastError: null },
  });

  let provider: OutboundEmailProvider;
  try {
    provider = options.provider ?? (await getOutboundEmailProvider());
  } catch (error) {
    return markFailure(email.id, shortError(error), { retryable: false, now, attempts });
  }

  try {
    const result = await provider.send({
      to: email.recipient,
      from: email.sender,
      subject: email.subject,
      body: email.body,
    });
    await prisma.outboundEmail.update({
      where: { id: email.id },
      data: {
        status: "SENT",
        provider: result.provider,
        providerMessageId: result.providerMessageId,
        sentAt: now,
        failedAt: null,
        lastError: null,
        attempts,
      },
    });
    return { ok: true };
  } catch (error) {
    const code = error instanceof OutboundProviderError ? error.code : "OUTBOUND_PROVIDER_FAILED";
    const retryable = error instanceof OutboundProviderError ? error.retryable : false;
    if (retryable && !options.isLastAttempt) {
      // Transient: ve QUEUED, runner se retry theo backoff.
      await prisma.outboundEmail.update({
        where: { id: email.id },
        data: { status: "QUEUED", lastError: code.slice(0, 500), attempts },
      });
      return { ok: false, error: code, retryable: true };
    }
    return markFailure(email.id, code, { retryable: false, now, attempts });
  }
}

async function markFailure(
  id: string,
  code: string,
  opts: { retryable: false; now: Date; attempts: number },
): Promise<{ ok: false; error: string; retryable: false }> {
  await prisma.outboundEmail.update({
    where: { id },
    data: {
      status: "FAILED",
      failedAt: opts.now,
      lastError: code.slice(0, 500),
      attempts: opts.attempts,
    },
  });
  return { ok: false, error: code, retryable: false };
}
