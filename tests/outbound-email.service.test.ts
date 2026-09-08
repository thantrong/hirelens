// Phase 5.5: Integration test cho outbound recruitment email service.
// - AI khong bao gio gui/draft email; chi HR authenticated xac nhan tu detail page.
// - Preview read-only (khong persist send attempt, khong enqueue).
// - Confirm ghi snapshot + durable job ATOMICALLY; idempotent under repeat/
//   concurrent requests. Send path chi chay qua queue worker (internal).
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  previewRecruitmentEmail,
  confirmRecruitmentEmail,
  sendOutboundEmailInternal,
  listOutboundEmailsForUser,
} from "@/services/outbound-email.service";
import { OutboundProviderError } from "@/infrastructure/outbound/outbound-provider";
import {
  resetDb,
  createUser,
  createJob,
  createCandidate,
  createApplication,
  authCtx,
} from "./helpers";
import type { OutboundEmailProvider } from "@/infrastructure/outbound/outbound-provider";

// Service goi scheduleLocalDrain (best-effort local queue) sau khi confirm;
// trong test ta mock no de khong chay worker ngay, tranh race voi assertion.
vi.mock("@/infrastructure/queue/job-runner", () => ({
  scheduleLocalDrain: vi.fn(),
}));

function fakeProvider(props: {
  onSend?: (input: { to: string; from: string; subject: string; body: string }) => void;
  result?: { provider: string; providerMessageId: string | null };
  error?: OutboundProviderError;
}): OutboundEmailProvider {
  return {
    async send(input) {
      props.onSend?.(input);
      if (props.error) throw props.error;
      return props.result ?? { provider: "FAKE", providerMessageId: "fake-msg-1" };
    },
  };
}

describe("previewRecruitmentEmail", () => {
  beforeAll(async () => {
    await resetDb();
    process.env.GMAIL_SEND_FROM = "sendfrom@test.dev";
    process.env.COMPANY_NAME = "Test Co";
  });

  afterEach(async () => {
    await resetDb();
  });

  it("INTERVIEW_INVITATION chi khi Application.status = INTERVIEW; REJECTED thi chan", async () => {
    const recruiter = await createUser("oe1@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oe1c@test.dev");
    const interviewApp = await createApplication(job.id, cand.id, "INTERVIEW");
    const rejectedApp = await createApplication(job.id, cand.id, "REJECTED");
    const screenedApp = await createApplication(job.id, cand.id, "SCREENED");

    const preview = await previewRecruitmentEmail(interviewApp.id, authCtx(recruiter), {
      type: "INTERVIEW_INVITATION",
    });
    expect(preview.recipient).toBe("oe1c@test.dev");
    expect(preview.sender).toBe("sendfrom@test.dev");
    expect(preview.subject).toContain("[Test Co]");
    expect(preview.body).toContain("Ung Vien");

    await expect(
      previewRecruitmentEmail(rejectedApp.id, authCtx(recruiter), {
        type: "INTERVIEW_INVITATION",
      }),
    ).rejects.toThrow("EMAIL_NOT_ALLOWED_FOR_STATUS");

    // AI-recommendation stage (SCREENED): khong bao gio duoc phep.
    await expect(
      previewRecruitmentEmail(screenedApp.id, authCtx(recruiter), {
        type: "INTERVIEW_INVITATION",
      }),
    ).rejects.toThrow("EMAIL_NOT_ALLOWED_FOR_STATUS");
  });

  it("REJECTION_THANK_YOU chi khi status = REJECTED", async () => {
    const recruiter = await createUser("oe2@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oe2c@test.dev");
    const interviewApp = await createApplication(job.id, cand.id, "INTERVIEW");
    const rejectedApp = await createApplication(job.id, cand.id, "REJECTED");

    const preview = await previewRecruitmentEmail(rejectedApp.id, authCtx(recruiter), {
      type: "REJECTION_THANK_YOU",
    });
    expect(preview.body).toContain("chưa phù hợp");

    await expect(
      previewRecruitmentEmail(interviewApp.id, authCtx(recruiter), {
        type: "REJECTION_THANK_YOU",
      }),
    ).rejects.toThrow("EMAIL_NOT_ALLOWED_FOR_STATUS");
  });

  it("candidate khong co email -> CANDIDATE_EMAIL_REQUIRED", async () => {
    const recruiter = await createUser("oe3@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate(undefined);
    const app = await createApplication(job.id, cand.id, "INTERVIEW");

    await expect(
      previewRecruitmentEmail(app.id, authCtx(recruiter), {
        type: "INTERVIEW_INVITATION",
      }),
    ).rejects.toThrow("CANDIDATE_EMAIL_REQUIRED");
  });

  it("candidate email sai dinh dang bi tu choi", async () => {
    const recruiter = await createUser("oe-invalid@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("not-an-email");
    const app = await createApplication(job.id, cand.id, "INTERVIEW");

    await expect(
      previewRecruitmentEmail(app.id, authCtx(recruiter), {
        type: "INTERVIEW_INVITATION",
      }),
    ).rejects.toThrow("CANDIDATE_EMAIL_REQUIRED");
  });

  it("RBAC: recruiter khong the xem/truy cap app cua nguoi khac; ADMIN thi duoc", async () => {
    const owner = await createUser("oe4o@test.dev", "RECRUITER");
    const intruder = await createUser("oe4i@test.dev", "RECRUITER");
    const admin = await createUser("oe4a@test.dev", "ADMIN");
    const job = await createJob(owner.id);
    const cand = await createCandidate("oe4c@test.dev");
    const app = await createApplication(job.id, cand.id, "INTERVIEW");

    await expect(
      previewRecruitmentEmail(app.id, authCtx(intruder), { type: "INTERVIEW_INVITATION" }),
    ).rejects.toThrow("APP_NOT_FOUND_OR_FORBIDDEN");

    const preview = await previewRecruitmentEmail(app.id, authCtx(admin), {
      type: "INTERVIEW_INVITATION",
    });
    expect(preview.recipient).toBe("oe4c@test.dev");
  });

  it("preview chi doc: khong impact DB (khong tao OutboundEmail, khong enqueue job)", async () => {
    const recruiter = await createUser("oe5@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oe5c@test.dev");
    const app = await createApplication(job.id, cand.id, "REJECTED");

    await previewRecruitmentEmail(app.id, authCtx(recruiter), {
      type: "REJECTION_THANK_YOU",
    });

    expect(await prisma.outboundEmail.count()).toBe(0);
    expect(await prisma.queueJob.count({ where: { type: "SEND_OUTBOUND_EMAIL" } })).toBe(0);
  });
});

describe("confirmRecruitmentEmail", () => {
  beforeAll(async () => {
    await resetDb();
    process.env.GMAIL_SEND_FROM = "sendfrom@test.dev";
    process.env.COMPANY_NAME = "Test Co";
  });

  afterEach(async () => {
    await resetDb();
  });

  it("bat buoc confirmed: true (explicit second step); preview khong duoc tinh la confirm", async () => {
    const recruiter = await createUser("oc1@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oc1c@test.dev");
    const app = await createApplication(job.id, cand.id, "INTERVIEW");

    await expect(
      confirmRecruitmentEmail(app.id, authCtx(recruiter), { type: "INTERVIEW_INVITATION" }),
    ).rejects.toThrow("EMAIL_CONFIRMATION_REQUIRED");
    await expect(
      confirmRecruitmentEmail(app.id, authCtx(recruiter), {
        type: "INTERVIEW_INVITATION",
        confirmed: true,
      }),
    ).resolves.toBeTruthy();
  });

  it("snapshot + durable job atomic; fields day du", async () => {
    const recruiter = await createUser("oc2@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oc2c@test.dev");
    const app = await createApplication(job.id, cand.id, "INTERVIEW");

    const before = new Date();
    const { email, queueJob } = await confirmRecruitmentEmail(app.id, authCtx(recruiter), {
      type: "INTERVIEW_INVITATION",
      confirmed: true,
    });

    expect(email.applicationId).toBe(app.id);
    expect(email.templateType).toBe("INTERVIEW_INVITATION");
    expect(email.templateVersion).toBe(1);
    expect(email.recipient).toBe("oc2c@test.dev");
    expect(email.sender).toBe("sendfrom@test.dev");
    expect(email.subject).toContain("[Test Co] Thư mời phỏng vấn");
    expect(email.body).toContain("Ung Vien");
    expect(email.status).toBe("QUEUED");
    expect(email.confirmedById).toBe(recruiter.id);
    expect(email.confirmedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());

    const queuedJob = await prisma.queueJob.findUnique({ where: { id: queueJob.id } });
    expect(queuedJob!.type).toBe("SEND_OUTBOUND_EMAIL");
    expect(queuedJob!.idempotencyKey).toBe(`send-outbound-email:${email.id}`);
    expect(queuedJob!.payload).toMatchObject({ outboundEmailAttemptId: email.id });
  });

  it("idempotent: confirm lap lai khong tao email/job thu hai", async () => {
    const recruiter = await createUser("oc3@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oc3c@test.dev");
    const app = await createApplication(job.id, cand.id, "REJECTED");

    const first = await confirmRecruitmentEmail(app.id, authCtx(recruiter), {
      type: "REJECTION_THANK_YOU",
      confirmed: true,
    });
    const second = await confirmRecruitmentEmail(app.id, authCtx(recruiter), {
      type: "REJECTION_THANK_YOU",
      confirmed: true,
    });

    expect(second.email.id).toBe(first.email.id);
    expect(await prisma.outboundEmail.count({ where: { applicationId: app.id } })).toBe(1);
    expect(
      await prisma.queueJob.count({
        where: { type: "SEND_OUTBOUND_EMAIL", idempotencyKey: `send-outbound-email:${first.email.id}` },
      }),
    ).toBe(1);
  });

  it("chan state run: confirm o trang thai khong cho phep van bi tu choi", async () => {
    const recruiter = await createUser("oc4@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id);
    const cand = await createCandidate("oc4c@test.dev");
    const app = await createApplication(job.id, cand.id, "SCREENED");

    await expect(
      confirmRecruitmentEmail(app.id, authCtx(recruiter), {
        type: "INTERVIEW_INVITATION",
        confirmed: true,
      }),
    ).rejects.toThrow("EMAIL_NOT_ALLOWED_FOR_STATUS");
    expect(await prisma.outboundEmail.count()).toBe(0);
  });

  it("chua cau hinh nguoi gui -> EMAIL_SENDER_UNCONFIGURED (khong ghi lan gi)", async () => {
    const original = process.env.GMAIL_SEND_FROM;
    delete process.env.GMAIL_SEND_FROM;
    delete process.env.GMAIL_MAILBOX_ADDRESS;
    try {
      const recruiter = await createUser("oc5@test.dev", "RECRUITER");
      const job = await createJob(recruiter.id);
      const cand = await createCandidate("oc5c@test.dev");
      const app = await createApplication(job.id, cand.id, "INTERVIEW");

      await expect(
        confirmRecruitmentEmail(app.id, authCtx(recruiter), {
          type: "INTERVIEW_INVITATION",
          confirmed: true,
        }),
      ).rejects.toThrow("EMAIL_SENDER_UNCONFIGURED");
      expect(await prisma.outboundEmail.count()).toBe(0);
      expect(await prisma.queueJob.count({ where: { type: "SEND_OUTBOUND_EMAIL" } })).toBe(0);
    } finally {
      if (original) process.env.GMAIL_SEND_FROM = original;
    }
  });

  it("history scoped theo user: listOutboundEmailsForUser", async () => {
    const owner = await createUser("oc6o@test.dev", "RECRUITER");
    const intruder = await createUser("oc6i@test.dev", "RECRUITER");
    const job = await createJob(owner.id);
    const cand = await createCandidate("oc6c@test.dev");
    const app = await createApplication(job.id, cand.id, "REJECTED");

    await confirmRecruitmentEmail(app.id, authCtx(owner), {
      type: "REJECTION_THANK_YOU",
      confirmed: true,
    });

    const history = await listOutboundEmailsForUser(app.id, authCtx(owner));
    expect(history).toHaveLength(1);
    expect(history[0].templateType).toBe("REJECTION_THANK_YOU");

    await expect(listOutboundEmailsForUser(app.id, authCtx(intruder))).rejects.toThrow(
      "APP_NOT_FOUND_OR_FORBIDDEN",
    );
  });
});

describe("sendOutboundEmailInternal (queue worker path)", () => {
  beforeAll(async () => {
    await resetDb();
    process.env.GMAIL_SEND_FROM = "sendfrom@test.dev";
    process.env.COMPANY_NAME = "Test Co";
  });

  afterEach(async () => {
    await resetDb();
  });

  async function snapShotApp(userId: string) {
    const job = await createJob(userId);
    const cand = await createCandidate("os1c@test.dev");
    const app = await createApplication(job.id, cand.id, "INTERVIEW");
    const { email } = await confirmRecruitmentEmail(app.id, authCtx({ id: userId, role: "ADMIN" }), {
      type: "INTERVIEW_INVITATION",
      confirmed: true,
    });
    return email;
  }

  it("success: teacher SENT + provider id/messageId/sentAt/attempts", async () => {
    const admin = await createUser("os1@test.dev", "ADMIN");
    const email = await snapShotApp(admin.id);
    const provider = fakeProvider({ result: { provider: "GMAIL", providerMessageId: "m123" } });

    const result = await sendOutboundEmailInternal(email.id, {
      provider,
      attempts: 2,
      isLastAttempt: true,
      now: new Date("2026-01-01T00:00:00Z"),
    });

    expect(result).toEqual({ ok: true });
    const row = await prisma.outboundEmail.findUniqueOrThrow({ where: { id: email.id } });
    expect(row.status).toBe("SENT");
    expect(row.provider).toBe("GMAIL");
    expect(row.providerMessageId).toBe("m123");
    expect(row.sentAt?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(row.attempts).toBe(2);
    expect(row.lastError).toBeNull();
  });

  it("transient (retryable) chua het attempts -> ve QUEUED, tra retryable", async () => {
    const admin = await createUser("os2@test.dev", "ADMIN");
    const email = await snapShotApp(admin.id);
    const provider = fakeProvider({
      error: new OutboundProviderError("GMAIL_RATE_LIMITED", true),
    });

    const result = await sendOutboundEmailInternal(email.id, {
      provider,
      attempts: 1,
      isLastAttempt: false,
    });

    expect(result).toEqual({ ok: false, error: "GMAIL_RATE_LIMITED", retryable: true });
    const row = await prisma.outboundEmail.findUniqueOrThrow({ where: { id: email.id } });
    expect(row.status).toBe("QUEUED");
    expect(row.lastError).toBe("GMAIL_RATE_LIMITED");
  });

  it("transient o attempt cuoi -> FAILED permanent", async () => {
    const admin = await createUser("os3@test.dev", "ADMIN");
    const email = await snapShotApp(admin.id);
    const provider = fakeProvider({
      error: new OutboundProviderError("OUTBOUND_PROVIDER_UNAVAILABLE", true),
    });

    const result = await sendOutboundEmailInternal(email.id, {
      provider,
      attempts: 3,
      isLastAttempt: true,
    });

    expect(result).toEqual({ ok: false, error: "OUTBOUND_PROVIDER_UNAVAILABLE", retryable: false });
    const row = await prisma.outboundEmail.findUniqueOrThrow({ where: { id: email.id } });
    expect(row.status).toBe("FAILED");
    expect(row.failedAt).not.toBeNull();
  });

  it("permanent error -> FAILED ngay (khong retry)", async () => {
    const admin = await createUser("os4@test.dev", "ADMIN");
    const email = await snapShotApp(admin.id);
    const provider = fakeProvider({
      error: new OutboundProviderError("GMAIL_OAUTH_FAILED", false),
    });

    const result = await sendOutboundEmailInternal(email.id, { provider });

    expect(result).toEqual({ ok: false, error: "GMAIL_OAUTH_FAILED", retryable: false });
    const row = await prisma.outboundEmail.findUniqueOrThrow({ where: { id: email.id } });
    expect(row.status).toBe("FAILED");
  });

  it("idempotent re-run: SENT khong gui lai", async () => {
    const admin = await createUser("os5@test.dev", "ADMIN");
    const email = await snapShotApp(admin.id);
    const onSend = vi.fn();
    const provider = fakeProvider({
      result: { provider: "GMAIL", providerMessageId: "m1" },
      onSend,
    });

    await sendOutboundEmailInternal(email.id, { provider });
    const second = await sendOutboundEmailInternal(email.id, { provider });

    expect(second).toEqual({ ok: true });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("khong tu dong gui lai khi lan gui truoc dung o trang thai khong xac dinh", async () => {
    const admin = await createUser("os-uncertain@test.dev", "ADMIN");
    const email = await snapShotApp(admin.id);
    await prisma.outboundEmail.update({
      where: { id: email.id },
      data: { status: "SENDING", attempts: 1 },
    });
    const onSend = vi.fn();

    const result = await sendOutboundEmailInternal(email.id, {
      provider: fakeProvider({ onSend }),
    });

    expect(result).toEqual({
      ok: false,
      error: "OUTBOUND_DELIVERY_UNCERTAIN",
      retryable: false,
    });
    expect(onSend).not.toHaveBeenCalled();
    const row = await prisma.outboundEmail.findUniqueOrThrow({
      where: { id: email.id },
    });
    expect(row.status).toBe("FAILED");
  });

  it("email khong ton tai -> OUTBOUND_EMAIL_NOT_FOUND (permanent)", async () => {
    const result = await sendOutboundEmailInternal("missing-id");
    expect(result).toEqual({ ok: false, error: "OUTBOUND_EMAIL_NOT_FOUND", retryable: false });
  });

  it("loi cau hinh provider (OUTBOUND_NOT_CONFIGURED) -> FAILED + can an toan (khong leak env)", async () => {
    const original = process.env.GMAIL_CLIENT_SECRET;
    process.env.GMAIL_CLIENT_SECRET = "super-secret-value";
    try {
      const admin = await createUser("os6@test.dev", "ADMIN");
      const email = await snapShotApp(admin.id);
      const provider = fakeProvider({
        error: new OutboundProviderError("OUTBOUND_NOT_CONFIGURED", false),
      });

      const result = await sendOutboundEmailInternal(email.id, { provider });
      expect(result).toEqual({ ok: false, error: "OUTBOUND_NOT_CONFIGURED", retryable: false });
      const row = await prisma.outboundEmail.findUniqueOrThrow({ where: { id: email.id } });
      expect(row.status).toBe("FAILED");
      expect(row.lastError).not.toContain("super-secret-value");
    } finally {
      if (original === undefined) delete process.env.GMAIL_CLIENT_SECRET;
      else process.env.GMAIL_CLIENT_SECRET = original;
    }
  });
});
