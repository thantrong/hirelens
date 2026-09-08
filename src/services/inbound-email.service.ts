import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { Prisma, type InboundEmail } from "@/generated/prisma/client";
import type { AuthContext } from "@/services/job.service";
import {
  InboundViewSchema,
  matchInboundJob,
  type InboundView,
} from "@/domain/inbound-email";
import type {
  InboxAttachment,
  InboxMessage,
  InboxProvider,
} from "@/infrastructure/inbox/inbox-provider";
import { createGmailInboxProvider } from "@/infrastructure/inbox/gmail.provider";
import {
  resolveGmailMailbox,
  resolveJobAliases,
} from "@/services/system-settings.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import {
  sanitizeFilename,
  validateResumeFile,
} from "@/services/resume.service";
import { enqueueJob } from "@/infrastructure/queue/job.repository";
import {
  parseResumeJobKey,
} from "@/domain/jobs";
import { enqueueProcessInboundEmail } from "@/infrastructure/queue/job-queue";

export interface SyncInboundOptions {
  provider?: InboxProvider;
  mailboxAddress?: string;
  aliases?: Record<string, string>;
  maxResults?: number;
}

function inboundScope(user: AuthContext): Prisma.InboundEmailWhereInput {
  return user.role === "ADMIN" ? {} : { recruiterId: user.id };
}

function shortError(error: unknown): string {
  return (error instanceof Error ? error.message : "INBOUND_SYNC_FAILED").slice(0, 500);
}

async function recordIgnoredAttachment(
  inboundEmailId: string,
  attachment: InboxAttachment,
) {
  const duplicate = attachment.providerAttachmentId
    ? await prisma.emailAttachment.findFirst({
        where: {
          inboundEmailId,
          providerAttachmentId: attachment.providerAttachmentId,
        },
      })
    : null;
  if (duplicate) return duplicate;
  return prisma.emailAttachment.create({
    data: {
      inboundEmailId,
      providerAttachmentId: attachment.providerAttachmentId,
      fileName: sanitizeFilename(attachment.fileName),
      mimeType: attachment.mimeType,
      fileSize: attachment.size,
      status: "IGNORED",
      reason: attachment.ignoredReason ?? "UNSUPPORTED_FILE_TYPE",
    },
  });
}

async function persistAttachment(
  inboundEmailId: string,
  attachment: InboxAttachment,
) {
  if (attachment.ignoredReason || !attachment.data) {
    return recordIgnoredAttachment(inboundEmailId, attachment);
  }
  const fileName = sanitizeFilename(attachment.fileName);
  const sha256 = createHash("sha256").update(attachment.data).digest("hex");
  const existing = await prisma.emailAttachment.findUnique({
    where: { inboundEmailId_sha256: { inboundEmailId, sha256 } },
  });
  if (existing) return existing;

  try {
    validateResumeFile({
      name: fileName,
      type: attachment.mimeType,
      size: attachment.data.length,
      buffer: attachment.data,
    });
  } catch (error) {
    return prisma.emailAttachment.create({
      data: {
        inboundEmailId,
        providerAttachmentId: attachment.providerAttachmentId,
        fileName,
        mimeType: attachment.mimeType,
        fileSize: attachment.data.length,
        sha256,
        status: "FAILED",
        reason: shortError(error),
      },
    }).catch(async (createError) => {
      if (createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002") {
        return prisma.emailAttachment.findUniqueOrThrow({
          where: { inboundEmailId_sha256: { inboundEmailId, sha256 } },
        });
      }
      throw createError;
    });
  }

  const stored = await fileStorage.save({
    fileName,
    buffer: attachment.data,
    mimeType: attachment.mimeType,
  });
  try {
    return await prisma.emailAttachment.create({
      data: {
        inboundEmailId,
        providerAttachmentId: attachment.providerAttachmentId,
        fileName,
        mimeType: attachment.mimeType,
        fileSize: attachment.data.length,
        sha256,
        storageKey: stored.key,
        status: "VALID",
      },
    });
  } catch (error) {
    await fileStorage.delete(stored.key).catch(() => {});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return prisma.emailAttachment.findUniqueOrThrow({
        where: { inboundEmailId_sha256: { inboundEmailId, sha256 } },
      });
    }
    throw error;
  }
}

async function persistMessage(
  message: InboxMessage,
  user: AuthContext,
  mailboxAddress: string,
  jobs: Array<{ id: string; title: string }>,
  aliases: Record<string, string>,
) {
  const unique = {
    provider_mailboxAddress_providerMessageId: {
      provider: message.provider,
      mailboxAddress,
      providerMessageId: message.providerMessageId,
    },
  } as const;
  const already = await prisma.inboundEmail.findUnique({ where: unique });
  if (already) return { item: already, created: false };

  const match = matchInboundJob(
    {
      subject: message.subject,
      recipients: message.recipients,
      fileNames: message.attachments.map((item) => item.fileName),
    },
    jobs,
    aliases,
  );
  let item: InboundEmail;
  try {
    item = await prisma.inboundEmail.create({
      data: {
        recruiterId: user.id,
        mailboxAddress,
        provider: message.provider,
        providerMessageId: message.providerMessageId,
        sender: message.sender,
        recipients: message.recipients,
        subject: message.subject,
        receivedAt: message.receivedAt,
        matchStatus: match.status,
        matchedJobId: match.status === "MATCHED" ? match.jobId : null,
        matchMethod: match.method,
        processingStatus: "UNMATCHED",
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        item: await prisma.inboundEmail.findUniqueOrThrow({ where: unique }),
        created: false,
      };
    }
    throw error;
  }

  for (const attachment of message.attachments) {
    try {
      await persistAttachment(item.id, attachment);
    } catch (error) {
      await prisma.emailAttachment.create({
        data: {
          inboundEmailId: item.id,
          providerAttachmentId: attachment.providerAttachmentId,
          fileName: sanitizeFilename(attachment.fileName),
          mimeType: attachment.mimeType,
          fileSize: attachment.size,
          status: "FAILED",
          reason: shortError(error),
        },
      }).catch(() => {});
    }
  }

  const validCount = await prisma.emailAttachment.count({
    where: { inboundEmailId: item.id, status: "VALID" },
  });
  if (match.status === "MATCHED" && validCount > 0) {
    item = await prisma.$transaction(async (tx) => {
      await enqueueProcessInboundEmail(item.id, tx);
      return tx.inboundEmail.update({
        where: { id: item.id },
        data: { processingStatus: "QUEUED", errorMessage: null },
      });
    });
  } else if (match.status === "MATCHED") {
    item = await prisma.inboundEmail.update({
      where: { id: item.id },
      data: {
        processingStatus: "FAILED",
        errorMessage: "NO_VALID_ATTACHMENTS",
      },
    });
  }
  return { item, created: true };
}

export async function syncInboundEmails(
  user: AuthContext,
  options: SyncInboundOptions = {},
) {
  const mailboxAddress =
    options.mailboxAddress ?? (await resolveGmailMailbox());
  if (!mailboxAddress) throw new Error("GMAIL_MAILBOX_NOT_CONFIGURED");
  const provider = options.provider ?? (await createGmailInboxProvider());
  const jobs = await prisma.job.findMany({
    where: {
      status: "OPEN",
      ...(user.role === "ADMIN" ? {} : { createdById: user.id }),
    },
    select: { id: true, title: true },
  });
  const fetched = await provider.fetchMessages({
    mailboxAddress,
    maxResults: options.maxResults,
  });
  let created = 0;
  let reused = 0;
  const errors: string[] = [];
  for (const message of fetched.messages) {
    try {
      const result = await persistMessage(
        message,
        user,
        mailboxAddress.toLowerCase(),
        jobs,
        options.aliases ?? (await resolveJobAliases()),
      );
      if (result.created) created++;
      else reused++;
    } catch (error) {
      errors.push(`${message.providerMessageId}:${shortError(error)}`);
    }
  }
  for (const failure of fetched.failures) {
    errors.push(`${failure.providerMessageId}:${failure.error}`);
    await prisma.inboundEmail.upsert({
      where: {
        provider_mailboxAddress_providerMessageId: {
          provider: "GMAIL",
          mailboxAddress: mailboxAddress.toLowerCase(),
          providerMessageId: failure.providerMessageId,
        },
      },
      create: {
        recruiterId: user.id,
        mailboxAddress: mailboxAddress.toLowerCase(),
        provider: "GMAIL",
        providerMessageId: failure.providerMessageId,
        sender: "Unknown sender",
        recipients: [mailboxAddress.toLowerCase()],
        receivedAt: new Date(),
        processingStatus: "FAILED",
        errorMessage: failure.error.slice(0, 500),
      },
      update: { errorMessage: failure.error.slice(0, 500) },
    }).catch(() => {});
  }
  return {
    fetched: fetched.messages.length + fetched.failures.length,
    created,
    reused,
    failed: errors.length,
    errors,
  };
}

export async function listInboundEmails(
  user: AuthContext,
  view: InboundView = "UNMATCHED",
) {
  const parsed = InboundViewSchema.parse(view);
  const where: Prisma.InboundEmailWhereInput = { ...inboundScope(user) };
  if (parsed === "UNMATCHED") {
    where.OR = [
      { matchStatus: { in: ["UNMATCHED", "AMBIGUOUS"] } },
      // Recovery visibility: if auto-match succeeded but the following enqueue
      // transaction failed, HR can still see and manually reassign this email.
      { processingStatus: "UNMATCHED" },
    ];
  } else if (parsed === "PROCESSING") {
    where.processingStatus = { in: ["QUEUED", "PROCESSING"] };
  } else {
    where.processingStatus = parsed;
  }
  return prisma.inboundEmail.findMany({
    where,
    orderBy: { receivedAt: "desc" },
    include: {
      matchedJob: { select: { id: true, title: true } },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          fileSize: true,
          status: true,
          reason: true,
          applicationId: true,
        },
      },
    },
    take: 100,
  });
}

export async function assignInboundEmail(
  inboundEmailId: string,
  jobId: string,
  user: AuthContext,
) {
  const [inbound, job] = await Promise.all([
    prisma.inboundEmail.findFirst({
      where: { id: inboundEmailId, ...inboundScope(user) },
    }),
    prisma.job.findFirst({
      where: {
        id: jobId,
        status: "OPEN",
        ...(user.role === "ADMIN" ? {} : { createdById: user.id }),
      },
    }),
  ]);
  if (!inbound) throw new Error("INBOUND_EMAIL_NOT_FOUND");
  if (!job) throw new Error("JOB_NOT_FOUND_OR_FORBIDDEN");
  if (inbound.processingStatus === "COMPLETED") {
    throw new Error("INBOUND_ALREADY_COMPLETED");
  }
  if (["QUEUED", "PROCESSING"].includes(inbound.processingStatus)) {
    throw new Error("INBOUND_ALREADY_PROCESSING");
  }
  const valid = await prisma.emailAttachment.count({
    where: {
      inboundEmailId,
      OR: [
        { status: "VALID" },
        { status: "PROCESSED", applicationId: { not: null } },
      ],
    },
  });
  if (valid === 0) throw new Error("NO_VALID_ATTACHMENTS");
  return prisma.$transaction(async (tx) => {
    const updated = await tx.inboundEmail.update({
      where: { id: inboundEmailId },
      data: {
        matchedJobId: job.id,
        matchStatus: "MATCHED",
        matchMethod: "MANUAL",
        processingStatus: "QUEUED",
        errorMessage: null,
      },
    });
    const queueJob = await enqueueProcessInboundEmail(inboundEmailId, tx);
    return { inboundEmail: updated, queueJob };
  });
}

function emailAddress(sender: string): string | null {
  const match = sender.match(/<([^<>\s]+@[^<>\s]+)>/) ?? sender.match(/([^\s<>]+@[^\s<>]+)/);
  return match?.[1]?.toLowerCase() ?? null;
}

function candidateName(sender: string, fileName: string): string {
  const display = sender.replace(/<[^>]+>/g, "").replace(/^['"]|['"]$/g, "").trim();
  if (display && !display.includes("@") && display !== "Unknown sender") return display;
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/^.*?(?:__|--)/, "")
    .replace(/[_-]+/g, " ")
    .trim() || "Unknown Candidate";
}

export async function processInboundEmailInternal(inboundEmailId: string) {
  const item = await prisma.inboundEmail.findUnique({
    where: { id: inboundEmailId },
    include: { matchedJob: true, attachments: { orderBy: { createdAt: "asc" } } },
  });
  if (!item) return { ok: false as const, error: "INBOUND_EMAIL_NOT_FOUND" };
  if (!item.matchedJob || item.matchStatus !== "MATCHED") {
    return { ok: false as const, error: "INBOUND_EMAIL_UNMATCHED" };
  }
  if (item.matchedJob.status !== "OPEN") {
    await prisma.inboundEmail.update({
      where: { id: item.id },
      data: { processingStatus: "FAILED", errorMessage: "JOB_CLOSED" },
    });
    return { ok: false as const, error: "JOB_CLOSED" };
  }
  await prisma.inboundEmail.update({
    where: { id: item.id },
    data: { processingStatus: "PROCESSING", errorMessage: null },
  });

  let processed = 0;
  const failures: string[] = [];
  for (const attachment of item.attachments) {
    if (attachment.status === "PROCESSED" && attachment.applicationId) continue;
    if (attachment.status !== "VALID" || !attachment.storageKey) continue;
    try {
      const claimed = await prisma.$transaction(async (tx) => {
        const claim = await tx.emailAttachment.updateMany({
          where: {
            id: attachment.id,
            status: "VALID",
            applicationId: null,
          },
          data: { status: "PROCESSED" },
        });
        if (claim.count === 0) return false;
        const candidate = await tx.candidate.create({
          data: {
            fullName: candidateName(item.sender, attachment.fileName),
            email: emailAddress(item.sender),
          },
        });
        const application = await tx.application.create({
          data: {
            jobId: item.matchedJob!.id,
            candidateId: candidate.id,
            status: "UPLOADED",
            source: "gmail",
          },
        });
        await tx.resumeFile.create({
          data: {
            applicationId: application.id,
            fileName: attachment.fileName,
            storageKey: attachment.storageKey!,
            fileType: attachment.mimeType,
            fileSize: attachment.fileSize,
            parseStatus: "PENDING",
            uploadedById: item.recruiterId,
          },
        });
        await enqueueJob({
          type: "PARSE_RESUME",
          payload: { applicationId: application.id },
          idempotencyKey: parseResumeJobKey(application.id),
          tx,
        });
        await tx.emailAttachment.update({
          where: { id: attachment.id },
          data: { status: "PROCESSED", applicationId: application.id, reason: null },
        });
        return true;
      });
      if (claimed) processed++;
    } catch (error) {
      failures.push(shortError(error));
    }
  }
  const remaining = await prisma.emailAttachment.count({
    where: { inboundEmailId: item.id, status: "VALID" },
  });
  if (failures.length > 0 || remaining > 0) {
    const error = failures[0] ?? "INBOUND_PROCESSING_INCOMPLETE";
    await prisma.inboundEmail.update({
      where: { id: item.id },
      data: { processingStatus: "FAILED", errorMessage: error },
    });
    return { ok: false as const, error };
  }
  const completedCount = await prisma.emailAttachment.count({
    where: { inboundEmailId: item.id, status: "PROCESSED" },
  });
  if (completedCount === 0) {
    await prisma.inboundEmail.update({
      where: { id: item.id },
      data: { processingStatus: "FAILED", errorMessage: "NO_VALID_ATTACHMENTS" },
    });
    return { ok: false as const, error: "NO_VALID_ATTACHMENTS" };
  }
  await prisma.inboundEmail.update({
    where: { id: item.id },
    data: { processingStatus: "COMPLETED", errorMessage: null },
  });
  return { ok: true as const, processed };
}
