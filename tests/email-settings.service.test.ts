import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  getEmailSettingsForUser,
  saveRecruiterEmailTemplate,
  updateEmailIdentity,
} from "@/services/email-settings.service";
import { previewRecruitmentEmail } from "@/services/outbound-email.service";
import {
  authCtx,
  createApplication,
  createCandidate,
  createJob,
  createUser,
  resetDb,
} from "./helpers";

describe("recruiter email settings", () => {
  beforeAll(async () => {
    await resetDb();
    process.env.COMPANY_NAME = "Fallback Co";
    process.env.GMAIL_SEND_FROM = "fallback@test.dev";
  });

  afterEach(async () => {
    await resetDb();
  });

  it("luu thong tin nguoi gui rieng cho tung HR", async () => {
    const first = await createUser("settings-1@test.dev", "RECRUITER");
    const second = await createUser("settings-2@test.dev", "RECRUITER");

    await updateEmailIdentity(authCtx(first), {
      companyName: "Cong ty Mot",
      senderEmail: "hr@mot.test",
    });

    const firstView = await getEmailSettingsForUser(authCtx(first));
    const secondView = await getEmailSettingsForUser(authCtx(second));
    expect(firstView).toMatchObject({
      companyName: "Cong ty Mot",
      senderEmail: "hr@mot.test",
      isCustomIdentity: true,
    });
    expect(secondView).toMatchObject({
      companyName: "Fallback Co",
      senderEmail: "fallback@test.dev",
      isCustomIdentity: false,
    });
  });

  it("moi lan luu template tao version moi va chi giu mot ban active", async () => {
    const recruiter = await createUser("template-version@test.dev", "RECRUITER");
    const base = {
      type: "INTERVIEW_INVITATION" as const,
      name: "Thu moi phong van",
      subjectTemplate: "Moi {{candidate_name}} phong van {{job_title}}",
      bodyTemplate: "Xin chao {{candidate_name}}, hen gap ban tai {{company_name}}.",
    };

    const first = await saveRecruiterEmailTemplate(authCtx(recruiter), base);
    const second = await saveRecruiterEmailTemplate(authCtx(recruiter), {
      ...base,
      subjectTemplate: "Lich phong van vi tri {{job_title}}",
    });

    expect(first.version).toBe(1);
    expect(second.version).toBe(2);
    expect(
      await prisma.recruiterEmailTemplate.count({
        where: { ownerId: recruiter.id, active: true },
      }),
    ).toBe(1);
  });

  it("tu choi placeholder khong duoc ho tro", async () => {
    const recruiter = await createUser("template-invalid@test.dev", "RECRUITER");
    await expect(
      saveRecruiterEmailTemplate(authCtx(recruiter), {
        type: "REJECTION_THANK_YOU",
        name: "Thu ket qua",
        subjectTemplate: "Ket qua {{unknown_value}}",
        bodyTemplate: "Xin chao {{candidate_name}}, cam on ban da ung tuyen.",
      }),
    ).rejects.toThrow();
  });

  it("preview dung cau hinh cua HR so huu tin tuyen dung ke ca khi Admin xem", async () => {
    const owner = await createUser("template-owner@test.dev", "RECRUITER");
    const admin = await createUser("template-admin@test.dev", "ADMIN");
    await updateEmailIdentity(authCtx(owner), {
      companyName: "Data Viet",
      senderEmail: "tuyendung@dataviet.test",
    });
    await saveRecruiterEmailTemplate(authCtx(owner), {
      type: "INTERVIEW_INVITATION",
      name: "Thu moi cua Data Viet",
      subjectTemplate: "[{{company_name}}] Moi phong van {{job_title}}",
      bodyTemplate: "Chao {{candidate_name}}, Data Viet moi ban tham gia phong van.",
    });
    const job = await createJob(owner.id, "Data Engineer");
    const candidate = await createCandidate("candidate@test.dev");
    const application = await createApplication(job.id, candidate.id, "INTERVIEW");

    const preview = await previewRecruitmentEmail(application.id, authCtx(admin), {
      type: "INTERVIEW_INVITATION",
    });
    expect(preview.sender).toBe("tuyendung@dataviet.test");
    expect(preview.subject).toContain("[Data Viet]");
    expect(preview.templateName).toBe("Thu moi cua Data Viet");
  });
});
