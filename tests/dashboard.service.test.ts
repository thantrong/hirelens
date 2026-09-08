import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { getDashboardStats } from "@/services/dashboard.service";
import { OperationalViewSchema } from "@/domain/operational-dashboard";
import {
  listApplicationsForUser,
  ListApplicationsQuerySchema,
} from "@/services/application.service";
import {
  authCtx,
  createAiEvaluation,
  createApplication,
  createCandidate,
  createJob,
  createUser,
  resetDb,
} from "./helpers";

describe("Dashboard service", () => {
  beforeAll(resetDb);
  afterEach(resetDb);

  it("dem dung nhom van hanh, funnel, RBAC va bo loc lien ket", async () => {
    const recruiter = await createUser("dashboard@test.dev", "RECRUITER");
    const other = await createUser("dashboard-other@test.dev", "RECRUITER");
    const job = await createJob(recruiter.id, "Backend Engineer");
    const otherJob = await createJob(other.id, "Other Job");
    const viewedAt = new Date("2026-08-17T03:00:00.000Z");

    const processing = await createApplication(
      job.id,
      (await createCandidate("processing@test.dev")).id,
      "UPLOADED",
    );
    const ready = await createApplication(
      job.id,
      (await createCandidate("ready@test.dev")).id,
      "SCREENED",
    );
    const failed = await createApplication(
      job.id,
      (await createCandidate("failed@test.dev")).id,
      "UPLOADED",
    );
    const shortlisted = await createApplication(
      job.id,
      (await createCandidate("shortlisted@test.dev")).id,
      "SHORTLISTED",
    );
    const interview = await createApplication(
      job.id,
      (await createCandidate("interview@test.dev")).id,
      "INTERVIEW",
    );
    await createApplication(
      otherJob.id,
      (await createCandidate("other@test.dev")).id,
      "SCREENED",
    );

    for (const [appId, parseStatus] of [
      [processing.id, "PENDING"],
      [ready.id, "SUCCESS"],
      [failed.id, "FAILED"],
      [shortlisted.id, "SUCCESS"],
      [interview.id, "SUCCESS"],
    ] as const) {
      await prisma.resumeFile.create({
        data: {
          applicationId: appId,
          fileName: `${appId}.pdf`,
          storageKey: `${appId}.pdf`,
          fileType: "application/pdf",
          fileSize: 100,
          parseStatus,
          uploadedById: recruiter.id,
        },
      });
    }
    await createAiEvaluation(ready.id);
    await createAiEvaluation(shortlisted.id);
    await createAiEvaluation(interview.id);
    await prisma.application.updateMany({
      where: { id: { in: [ready.id, failed.id, shortlisted.id, interview.id] } },
      data: { firstViewedAt: viewedAt, lastViewedAt: viewedAt, firstViewedById: recruiter.id },
    });
    await prisma.hrDecision.createMany({
      data: [
        { applicationId: shortlisted.id, decision: "SHORTLIST", decidedById: recruiter.id },
        { applicationId: interview.id, decision: "INTERVIEW", decidedById: recruiter.id },
      ],
    });

    const stats = await getDashboardStats(authCtx(recruiter));
    expect(stats.totalApplications).toBe(5);
    expect(stats.operational).toEqual({
      UNVIEWED: 1,
      PROCESSING: 1,
      READY_FOR_REVIEW: 1,
      FAILED: 1,
      SHORTLISTED: 1,
      INTERVIEW: 1,
    });
    expect(stats.funnel.map(({ count }) => count)).toEqual([5, 3, 3, 4, 1, 1]);

    for (const view of OperationalViewSchema.options) {
      const result = await listApplicationsForUser(
        authCtx(recruiter),
        ListApplicationsQuerySchema.parse({ operationalView: view }),
      );
      expect(result.total).toBe(stats.operational[view]);
    }
  });
});
