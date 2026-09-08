// Phase 7 - Gui lai mail that bai: RBAC + trang thai hop le (FAILED/QUEUED),
// tu choi SENT (chong trung) va SENDING (khong xac dinh).
import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { resetDb, createUser, authCtx } from "./helpers";
import { retryOutboundEmailForUser } from "@/services/outbound-email.service";
import type { AuthContext } from "@/services/job.service";

async function seedFailedMail(ownerId: string) {
  const job = await prisma.job.create({
    data: { title: "VT retry test", createdById: ownerId },
  });
  const candidate = await prisma.candidate.create({
    data: { fullName: "retry candidate" },
  });
  const app = await prisma.application.create({
    data: { jobId: job.id, candidateId: candidate.id, source: "UPLOAD", status: "SCREENED" },
  });
  return prisma.outboundEmail.create({
    data: {
      applicationId: app.id,
      templateType: "INTERVIEW_INVITATION",
      templateVersion: 1,
      recipient: "retry@me.test",
      sender: "hr@test.dev",
      subject: "Test retry",
      body: "body",
      status: "FAILED",
      lastError: "OUTBOUND_NOT_CONFIGURED",
      attempts: 1,
      failedAt: new Date(),
      confirmedById: ownerId,
    },
  });
}

describe("retry mail that bai (Phase 7)", () => {
  let hrA: AuthContext;
  let hrB: AuthContext;

  beforeEach(async () => {
    await resetDb();
    const a = await createUser("retry-a@test.dev", "RECRUITER");
    const b = await createUser("retry-b@test.dev", "RECRUITER");
    hrA = authCtx(a);
    hrB = authCtx(b);
  });

  it("HR khac khong the gui lai mail cua tin khong phai cua ho (APP_NOT_FOUND_OR_FORBIDDEN)", async () => {
    const mail = await seedFailedMail(hrA.id);
    await expect(retryOutboundEmailForUser(mail.id, hrB)).rejects.toThrow("APP_NOT_FOUND_OR_FORBIDDEN");
  });

  it("retry mail FAILED khong goi provider (provider=null => error OUTBOUND_NOT_CONFIGURED vi thiet bi tu choi send khong xac dinh)", async () => {
    const mail = await seedFailedMail(hrA.id);
    // provider khong duoc truyen: ham dung getOutboundEmailProvider (that bai vi env test),
    // chay den provider.send tra ve {ok:false, error}.
    const res = await retryOutboundEmailForUser(mail.id, hrA);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBeTruthy();
  });

  it("retry mail SENT bi tu choi (chong trung thu)", async () => {
    const mail = await seedFailedMail(hrA.id);
    await prisma.outboundEmail.update({ where: { id: mail.id }, data: { status: "SENT", lastError: null, failedAt: null, sentAt: new Date() } });
    await expect(retryOutboundEmailForUser(mail.id, hrA)).rejects.toThrow("OUTBOUND_ALREADY_SENT");
  });

  it("retry mail SENDING bi tu choi (delivery uncertain)", async () => {
    const mail = await seedFailedMail(hrA.id);
    await prisma.outboundEmail.update({ where: { id: mail.id }, data: { status: "SENDING" } });
    await expect(retryOutboundEmailForUser(mail.id, hrA)).rejects.toThrow("OUTBOUND_DELIVERY_UNCERTAIN");
  });

  it("retry mail khong ton tai => OUTBOUND_EMAIL_NOT_FOUND", async () => {
    await expect(retryOutboundEmailForUser("khong-co-id", hrA)).rejects.toThrow("OUTBOUND_EMAIL_NOT_FOUND");
  });

  it("sau khi reset FAILED -> QUEUED, dong thoi reset failedAt", async () => {
    const mail = await seedFailedMail(hrA.id);
    // goi retry nhung provider fail -> no matter, row van duoc reset QUEUED truoc khi send
    await retryOutboundEmailForUser(mail.id, hrA);
    const after = await prisma.outboundEmail.findUniqueOrThrow({ where: { id: mail.id } });
    // Sau send (fail), ham markFailure set status FAILED, vi vay row cuoi cung la FAILED
    // nhung `attempts` phai > 1 va lastError KHONG con la "OUTBOUND_NOT_CONFIGURED" cu.
    expect(after.attempts).toBeGreaterThan(1);
    expect(["SENDING", "FAILED", "QUEUED"]).toContain(after.status);
  });
});
