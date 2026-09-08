import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { authCtx, createJob, createUser, resetDb } from "./helpers";
import type {
  InboxFetchResult,
  InboxMessage,
  InboxProvider,
} from "@/infrastructure/inbox/inbox-provider";
import {
  assignInboundEmail,
  listInboundEmails,
  processInboundEmailInternal,
  syncInboundEmails,
} from "@/services/inbound-email.service";
import { matchInboundJob } from "@/domain/inbound-email";
import { runDrainOnce } from "@/infrastructure/queue/job-runner";
import { makePdf } from "./fixtures";

class FakeInboxProvider implements InboxProvider {
  constructor(private readonly result: InboxFetchResult) {}
  async fetchMessages() {
    return this.result;
  }
}

function message(
  id: string,
  options: Partial<InboxMessage> & { data?: Buffer } = {},
): InboxMessage {
  const data = options.data ?? Buffer.from("%PDF-1.4\nvalid fake cv");
  return {
    provider: "GMAIL",
    providerMessageId: id,
    sender: "Jane Doe <jane@example.com>",
    recipients: ["cv@example.com"],
    subject: "Engineer",
    receivedAt: new Date("2026-08-17T10:00:00Z"),
    attachments: [
      {
        providerAttachmentId: `${id}-a1`,
        fileName: "Engineer__Jane_Doe.pdf",
        mimeType: "application/pdf",
        size: data.length,
        inline: false,
        data,
      },
    ],
    ...options,
  };
}

describe("inbound email intake", () => {
  beforeEach(resetDb);

  it("returns AMBIGUOUS for multiple exact normalized job titles", () => {
    expect(
      matchInboundJob(
        { subject: "Senior Engineer", recipients: [], fileNames: [] },
        [
          { id: "a", title: "Senior Engineer" },
          { id: "b", title: "Senior Engineer" },
        ],
      ),
    ).toEqual({ status: "AMBIGUOUS", jobId: null, method: "EXACT_JOB_TITLE" });
  });

  it("deduplicates provider messages and attachment content", async () => {
    const recruiter = await createUser("dedup@inbound.test", "RECRUITER");
    await createJob(recruiter.id, "Engineer");
    const same = message("m-dedup");
    same.attachments.push({
      ...same.attachments[0],
      providerAttachmentId: "m-dedup-a2",
      fileName: "duplicate-copy.pdf",
    });
    const provider = new FakeInboxProvider({ messages: [same], failures: [] });
    const options = { provider, mailboxAddress: "CV@Example.com" };
    await syncInboundEmails(authCtx(recruiter), options);
    await syncInboundEmails(authCtx(recruiter), options);
    expect(await prisma.inboundEmail.count()).toBe(1);
    expect(await prisma.emailAttachment.count()).toBe(1);
    expect(await prisma.queueJob.count({ where: { type: "PROCESS_INBOUND_EMAIL" } })).toBe(1);
  });

  it("isolates malformed attachments and messages within a sync batch", async () => {
    const recruiter = await createUser("batch@inbound.test", "RECRUITER");
    await createJob(recruiter.id, "Engineer");
    const provider = new FakeInboxProvider({
      messages: [
        message("bad", { data: Buffer.from("not a pdf") }),
        message("good"),
      ],
      failures: [{ providerMessageId: "malformed", error: "GMAIL_MESSAGE_MALFORMED" }],
    });
    const result = await syncInboundEmails(authCtx(recruiter), {
      provider,
      mailboxAddress: "cv@example.com",
    });
    expect(result).toMatchObject({ fetched: 3, created: 2, failed: 1 });
    expect(await prisma.inboundEmail.count()).toBe(3);
    expect(await prisma.emailAttachment.count({ where: { status: "FAILED" } })).toBe(1);
    expect(await prisma.emailAttachment.count({ where: { status: "VALID" } })).toBe(1);
  });

  it("enforces recruiter ownership for listing and manual assignment", async () => {
    const owner = await createUser("owner@inbound.test", "RECRUITER");
    const stranger = await createUser("stranger@inbound.test", "RECRUITER");
    const ownerJob = await createJob(owner.id, "Backend Engineer");
    const strangerJob = await createJob(stranger.id, "Other Job");
    await syncInboundEmails(authCtx(owner), {
      provider: new FakeInboxProvider({
        messages: [message("owned", { subject: "Unknown role" })],
        failures: [],
      }),
      mailboxAddress: "cv@example.com",
    });
    const inbound = await prisma.inboundEmail.findFirstOrThrow();
    expect(await listInboundEmails(authCtx(stranger), "UNMATCHED")).toHaveLength(0);
    await expect(
      assignInboundEmail(inbound.id, strangerJob.id, authCtx(stranger)),
    ).rejects.toThrow("INBOUND_EMAIL_NOT_FOUND");
    await expect(
      assignInboundEmail(inbound.id, strangerJob.id, authCtx(owner)),
    ).rejects.toThrow("JOB_NOT_FOUND_OR_FORBIDDEN");
    await expect(assignInboundEmail(inbound.id, ownerJob.id, authCtx(owner))).resolves.toBeTruthy();
  });

  it("manual assignment queues processing, creates one snapshot per CV, and chains parse", async () => {
    const recruiter = await createUser("chain@inbound.test", "RECRUITER");
    const job = await createJob(recruiter.id, "Platform Engineer");
    const pdf = makePdf([
      "JANE DOE",
      "Email: jane@example.com",
      "Platform engineer with TypeScript experience",
    ]);
    await syncInboundEmails(authCtx(recruiter), {
      provider: new FakeInboxProvider({
        messages: [message("chain", { subject: "Unclassified", data: pdf })],
        failures: [],
      }),
      mailboxAddress: "cv@example.com",
    });
    const inbound = await prisma.inboundEmail.findFirstOrThrow();
    await assignInboundEmail(inbound.id, job.id, authCtx(recruiter));

    const inboundDrain = await runDrainOnce({ types: ["PROCESS_INBOUND_EMAIL"] });
    expect(inboundDrain.succeeded).toBe(1);
    const attachment = await prisma.emailAttachment.findFirstOrThrow();
    expect(attachment.status).toBe("PROCESSED");
    expect(attachment.applicationId).toBeTruthy();
    expect(await prisma.candidate.count()).toBe(1);
    expect(await prisma.resumeFile.count()).toBe(1);
    expect(await prisma.queueJob.count({ where: { type: "PARSE_RESUME" } })).toBe(1);

    const parseDrain = await runDrainOnce({ types: ["PARSE_RESUME"] });
    expect(parseDrain.succeeded).toBe(1);
    expect(await prisma.queueJob.count({ where: { type: "EVALUATE_APPLICATION" } })).toBe(1);
  });

  it("van hien thi email da match neu enqueue chua kip hoan tat", async () => {
    const recruiter = await createUser("visible@inbound.test", "RECRUITER");
    const job = await createJob(recruiter.id, "Engineer");
    await prisma.inboundEmail.create({
      data: {
        recruiterId: recruiter.id,
        mailboxAddress: "cv@example.com",
        providerMessageId: "matched-without-job",
        sender: "candidate@example.com",
        receivedAt: new Date(),
        matchStatus: "MATCHED",
        processingStatus: "UNMATCHED",
        matchedJobId: job.id,
      },
    });

    const visible = await listInboundEmails(authCtx(recruiter), "UNMATCHED");
    expect(visible.map((item) => item.providerMessageId)).toContain(
      "matched-without-job",
    );
  });

  it("hai worker dong thoi chi tao mot application cho moi attachment", async () => {
    const recruiter = await createUser("claim@inbound.test", "RECRUITER");
    await createJob(recruiter.id, "Engineer");
    await syncInboundEmails(authCtx(recruiter), {
      provider: new FakeInboxProvider({
        messages: [message("claim-once")],
        failures: [],
      }),
      mailboxAddress: "cv@example.com",
    });
    const inbound = await prisma.inboundEmail.findFirstOrThrow();

    await Promise.all([
      processInboundEmailInternal(inbound.id),
      processInboundEmailInternal(inbound.id),
    ]);

    expect(await prisma.application.count()).toBe(1);
    expect(await prisma.candidate.count()).toBe(1);
    const attachment = await prisma.emailAttachment.findFirstOrThrow();
    expect(attachment.status).toBe("PROCESSED");
    expect(attachment.applicationId).toBeTruthy();
  });
});
