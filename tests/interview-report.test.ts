// Phase 6: Tests cho lich phong van, reminder sweep va bao cao funnel CSV.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  cancelInterviewForUser,
  getInterviewForUser,
  runDueInterviewReminders,
  scheduleInterviewForUser,
} from "@/services/interview.service";
import {
  computeFunnel,
  funnelToCsv,
  ReportRangeSchema,
} from "@/services/report.service";
import {
  listBoardApplications,
} from "@/services/application.service";
import type { OutboundEmailProvider } from "@/infrastructure/outbound/outbound-provider";
import { resetDb, createUser, authCtx, createJob, createCandidate, createApplication } from "./helpers";
import type { AuthContext } from "@/services/job.service";

const mockedProvider = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/infrastructure/outbound", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/outbound")>();
  return {
    ...actual,
    getOutboundEmailProvider: vi.fn(async () => mockedProvider as unknown as OutboundEmailProvider),
  };
});
// Moi truong test khong co cau hinh nguoi gui - mock resolver de reminder chay duoc.
vi.mock("@/services/outbound-email.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/outbound-email.service")>();
  return {
    ...actual,
    resolveOutboundSender: vi.fn(async () => "hr-remind@test.dev"),
    resolveCompanyName: vi.fn(async () => "Cong ty Test"),
  };
});

describe("interview scheduling", () => {
  let ctx: AuthContext;
  let appId: string;

  beforeEach(async () => {
    await resetDb();
    mockedProvider.send.mockReset();
    const recruiter = await createUser("hr-schedule@test.dev", "RECRUITER");
    ctx = authCtx(recruiter);
    const job = await createJob(recruiter.id, "FE");
    const candidate = await createCandidate("iv-cand@test.dev");
    const app = await createApplication(job.id, candidate.id, "INTERVIEW");
    appId = app.id;
  });

  afterEach(async () => {
    await resetDb();
  });

  it("dat lich moi -> SCHEDULED, doc lai thay cung du lieu", async () => {
    const when = new Date(Date.now() + 3600_000);
    await scheduleInterviewForUser(appId, ctx, {
      scheduledAt: when.toISOString(),
      durationMin: 45,
      location: "https://meet.google.com/abc",
    });
    const got = await getInterviewForUser(appId, ctx);
    expect(got).not.toBeNull();
    expect(got!.status).toBe("SCHEDULED");
    expect(got!.durationMin).toBe(45);
    expect(got!.location).toBe("https://meet.google.com/abc");
    expect(got!.reminderSentAt).toBeNull();
  });

  it("doi lich -> update + reset reminderSentAt", async () => {
    await scheduleInterviewForUser(appId, ctx, {
      scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    await prisma.interviewSchedule.updateMany({
      where: { applicationId: appId },
      data: { reminderSentAt: new Date() },
    });
    const later = new Date(Date.now() + 7200_000);
    await scheduleInterviewForUser(appId, ctx, { scheduledAt: later.toISOString(), durationMin: 90 });
    const got = await getInterviewForUser(appId, ctx);
    expect(got!.durationMin).toBe(90);
    expect(got!.reminderSentAt).toBeNull(); // lich moi -> phai quet reminder lai
  });

  it("huy lich -> CANCELLED; huy tiep bao loi INTERVIEW_NOT_SCHEDULED", async () => {
    await scheduleInterviewForUser(appId, ctx, { scheduledAt: new Date(Date.now() + 3600_000).toISOString() });
    await expect(cancelInterviewForUser(appId, ctx)).resolves.toBeTruthy();
    await expect(cancelInterviewForUser(appId, ctx)).rejects.toThrowError("INTERVIEW_NOT_SCHEDULED");
  });

  it("recruiter khac khong thay lich cua ho so nguoi khac", async () => {
    await scheduleInterviewForUser(appId, ctx, { scheduledAt: new Date(Date.now() + 3600_000).toISOString() });
    const stranger = await createUser("stranger-iv@test.dev", "RECRUITER");
    await expect(getInterviewForUser(appId, authCtx(stranger))).rejects.toThrowError(
      "APPLICATION_NOT_FOUND",
    );
  });
});

describe("interview reminder sweep", () => {
  let ctx: AuthContext;
  let appIdDue: string;
  let appIdFar: string;
  let appIdNoEmail: string;

  beforeEach(async () => {
    await resetDb();
    mockedProvider.send.mockReset();
    mockedProvider.send.mockResolvedValue({ provider: "fake", providerMessageId: "m1" });
    const recruiter = await createUser("hr-remind@test.dev", "RECRUITER");
    ctx = authCtx(recruiter);
    const job = await createJob(recruiter.id, "BE");
    const mk = async (email: string | null) => {
      const candidate = await prisma.candidate.create({
        data: email
          ? { fullName: "Cand " + email, email }
          : { fullName: "Cand No Email" },
      });
      const app = await createApplication(job.id, candidate.id, "INTERVIEW");
      return app.id;
    };
    appIdDue = await mk("due@test.dev");
    appIdFar = await mk("far@test.dev");
    appIdNoEmail = await mk(null);
    // due: con < 24h -> quet thay
    await scheduleInterviewForUser(appIdDue, ctx, {
      scheduledAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
    });
    // far: > 24h -> khong quet
    await scheduleInterviewForUser(appIdFar, ctx, {
      scheduledAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
    });
    // noEmail: trong cua so nhung thieu email -> failed
    await scheduleInterviewForUser(appIdNoEmail, ctx, {
      scheduledAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
    });
  });

  afterEach(async () => {
    await resetDb();
  });

  it("chi gui cho lich den han; thieu email khong danh dau da gui", async () => {
    const result = await runDueInterviewReminders();
    expect(result.due).toBe(2);
    expect(result.sent).toBe(1);
    expect(result.failed.length).toBe(1);
    expect(mockedProvider.send).toHaveBeenCalledTimes(1);
    const sentTo = mockedProvider.send.mock.calls[0][0] as { to: string };
    expect(sentTo.to).toBe("due@test.dev");

    const dueRow = await prisma.interviewSchedule.findUniqueOrThrow({ where: { applicationId: appIdDue } });
    expect(dueRow.reminderSentAt).not.toBeNull();
    const noEmailRow = await prisma.interviewSchedule.findUniqueOrThrow({
      where: { applicationId: appIdNoEmail },
    });
    // that bai -> giu null de quet sau co co hoi lai khi bo sung email
    expect(noEmailRow.reminderSentAt).toBeNull();
    expect(noEmailRow.status).toBe("SCHEDULED");
  });

  it("chay sweep lan nua -> khong gui lap (idempotent)", async () => {
    await runDueInterviewReminders();
    const second = await runDueInterviewReminders();
    expect(second.sent).toBe(0); // due chi con email loi, da gui roi thi bo qua
    expect(mockedProvider.send).toHaveBeenCalledTimes(1);
  });
});

describe("report funnel", () => {
  let recruiterId: string;
  let ctx: AuthContext;

  beforeEach(async () => {
    await resetDb();
    const recruiter = await createUser("hr-report@test.dev", "RECRUITER");
    recruiterId = recruiter.id;
    ctx = authCtx(recruiter);
  });

  afterEach(async () => {
    await resetDb();
  });

  it("gom dung counter theo trang thai va xuat CSV BOM", async () => {
    const jobA = await createJob(recruiterId, "Data Analyst");
    for (const status of ["SHORTLISTED", "INTERVIEW", "REJECTED"]) {
      const cand = await createCandidate(status.toLowerCase() + "@r.test");
      const app = await createApplication(jobA.id, cand.id, status);
      await prisma.application.update({ where: { id: app.id }, data: { currentScore: 80 } });
    }
    const range = ReportRangeSchema.parse({
      from: new Date(Date.now() - 24 * 3600_000).toISOString().slice(0, 10),
      to: new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 10),
    });
    const report = await computeFunnel(ctx, range);
    expect(report.totals.received).toBe(3);
    expect(report.totals.shortlisted).toBe(1);
    expect(report.totals.interviewed).toBe(1);
    expect(report.totals.rejected).toBe(1);
    expect(report.byJob[0]?.jobTitle).toBe("Data Analyst");

    const csv = funnelToCsv(report);
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM UTF-8 cho Excel
    expect(csv).toContain("Ho so nhan moi,3");
    expect(csv).toContain("Data Analyst");
  });

  it("range khong hop le bi schema tu choi", () => {
    expect(ReportRangeSchema.safeParse({ from: "khong-phai-ngay" }).success).toBe(false);
  });
});

describe("kanban board service", () => {
  beforeEach(async () => resetDb());
  afterEach(async () => resetDb());

  it("tra card theo scope recruiter va map dung truong", async () => {
    const recruiter = await createUser("hr-board@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "QA");
    const cand = await createCandidate("board@test.dev");
    const app = await createApplication(job.id, cand.id, "SCREENED");
    await prisma.application.update({
      where: { id: app.id },
      data: { currentScore: 66, currentRecommendation: "POTENTIAL_FIT" },
    });
    const cards = await listBoardApplications(authCtx(recruiter));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: app.id,
      candidateName: cards[0].candidateName,
      jobTitle: "QA",
      status: "SCREENED",
      score: 66,
      recommendation: "POTENTIAL_FIT",
    });
  });
});
