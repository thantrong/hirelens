// Phase 7 - danh sach mail da gui: RBAC + loc + tim kiem + phan trang.
import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { resetDb, createUser, authCtx } from "./helpers";
import {
  listAllOutboundEmailsForUser,
  OutboundEmailListQuerySchema,
} from "@/services/outbound-email.service";
import type { AuthContext } from "@/services/job.service";

async function seedMail(opts: {
  ownerId: string;
  recipient: string;
  subject: string;
  status?: "QUEUED" | "SENDING" | "SENT" | "FAILED";
}) {
  const job = await prisma.job.create({
    data: { title: "VT " + opts.recipient, createdById: opts.ownerId },
  });
  const candidate = await prisma.candidate.create({
    data: { fullName: "UNG VIEN " + opts.recipient },
  });
  const app = await prisma.application.create({
    data: { jobId: job.id, candidateId: candidate.id, source: "UPLOAD", status: "SCREENED" },
  });
  return prisma.outboundEmail.create({
    data: {
      applicationId: app.id,
      templateType: "INTERVIEW_INVITATION",
      templateVersion: 1,
      recipient: opts.recipient,
      sender: "hr@test.dev",
      subject: opts.subject,
      body: "Noi dung: " + opts.subject,
      status: opts.status ?? "SENT",
      confirmedById: opts.ownerId,
      sentAt: opts.status === "SENT" || !opts.status ? new Date() : null,
    },
  });
}

describe("danh sach mail da gui (Phase 7)", () => {
  let admin: AuthContext;
  let hrA: AuthContext;
  let hrB: AuthContext;

  beforeEach(async () => {
    await resetDb();
    const a = await createUser("mail-a@test.dev", "RECRUITER");
    const b = await createUser("mail-b@test.dev", "RECRUITER");
    const ad = await createUser("mail-admin@test.dev", "ADMIN");
    hrA = authCtx(a);
    hrB = authCtx(b);
    admin = authCtx(ad);
    await seedMail({ ownerId: a.id, recipient: "sv@gmail.com", subject: "Moi phong van" });
    await seedMail({ ownerId: a.id, recipient: "khac@gmail.com", subject: "Nhac lich", status: "FAILED" });
    await seedMail({ ownerId: hrB.id, recipient: "b@gmail.com", subject: "Cua HR B" });
  });

  it("RECRUITER chi thay mail cua tin minh tao", async () => {
    const res = await listAllOutboundEmailsForUser(hrA, { page: 1 });
    expect(res.total).toBe(2);
    expect(res.items.every((i) => i.recipient !== "b@gmail.com")).toBe(true);
  });

  it("ADMIN thay tat ca", async () => {
    const res = await listAllOutboundEmailsForUser(admin, { page: 1 });
    expect(res.total).toBe(3);
  });

  it("loc theo trang thai", async () => {
    const res = await listAllOutboundEmailsForUser(admin, { page: 1, status: "FAILED" });
    expect(res.total).toBe(1);
    expect(res.items[0].recipient).toBe("khac@gmail.com");
  });

  it("tim kiem theo nguoi nhan (khong phan biet hoa thuong)", async () => {
    const res = await listAllOutboundEmailsForUser(admin, { page: 1, q: "SV@GMAIL" });
    expect(res.total).toBe(1);
    expect(res.items[0].candidateName).toContain("UNG VIEN sv@gmail.com".slice(0, 8));
  });

  it("phan trang dung", async () => {
    const p1 = await listAllOutboundEmailsForUser(admin, { page: 1 });
    const p2 = await listAllOutboundEmailsForUser(admin, { page: 2 });
    expect(p1.items).toHaveLength(3);
    expect(p2.items).toHaveLength(0);
  });

  it("query schema: thieu page -> 1, page 0 -> loi, status lai -> loi", () => {
    expect(OutboundEmailListQuerySchema.parse({}).page).toBe(1);
    expect(() => OutboundEmailListQuerySchema.parse({ page: "0" })).toThrow();
    expect(
      OutboundEmailListQuerySchema.safeParse({ status: "NOPE" }).success,
    ).toBe(false);
  });
});
