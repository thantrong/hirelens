// Phase 6 - JD chi tiet: truong moi, AI snapshot mapping va signature.
import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createJob,
  updateJobForUser,
} from "@/services/job.service";
import { buildJobSnapshot } from "@/services/ai-input.service";
import { resumeEvaluationSignature } from "@/domain/jobs";
import { resetDb, createUser, authCtx } from "./helpers";
import type { AuthContext } from "@/services/job.service";

describe("detailed JD (Phase 6)", () => {
  let ctx: AuthContext;

  async function setup() {
    await resetDb();
    const recruiter = await createUser("jd-hr@test.dev", "RECRUITER");
    ctx = authCtx(recruiter);
    return ctx;
  }

  it("tao tin day du truong -> roundtrip qua DB dung gia tri", async () => {
    const ctx = await setup();
    const deadline = new Date("2026-12-31T00:00:00.000Z");
    const job = await createJob(
      {
        title: "Unity Game Developer",
        level: "MIDDLE",
        description: "We are looking for a Unity dev.",
        responsibilities: "Phat trien game content bang Unity\nToi uu hieu nang",
        requirements: "Thanh thao C#\nDoc hieu tai lieu tieng Anh",
        benefits: "Luong thang 13\nBao hiem suc khoeo cao cap",
        location: "Q.Tan Phu, TP.HCM",
        workType: "HYBRID" as const,
        salaryMin: 15,
        salaryMax: 25,
        applicationDeadline: deadline,
        requiredSkills: ["Unity", "C#"],
        minYearsExperience: 1,
      },
      ctx.id,
    );
    const saved = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved.workType).toBe("HYBRID");
    expect(saved.salaryMin).toBe(15);
    expect(saved.salaryMax).toBe(25);
    expect(saved.applicationDeadline?.toISOString()).toBe(deadline.toISOString());
    expect(saved.responsibilities).toContain("Unity");
    expect(saved.requirements).toContain("C#");
  });

  it("buildJobSnapshot map dung: deadline Date -> ISO, truong rong -> null", () => {
    const snap = buildJobSnapshot({
      title: "FE",
      level: "MIDDLE",
      minYearsExperience: 2,
      requiredSkills: ["React"],
      responsibilities: "  Build UIs  ",
      location: "", // rong -> null
      salaryMin: 10,
      salaryMax: null,
      applicationDeadline: new Date("2026-06-01T00:00:00.000Z"),
    });
    expect(snap.responsibilities).toBe("Build UIs");
    expect(snap.location).toBeNull();
    expect(snap.salaryMin).toBe(10);
    expect(snap.salaryMax).toBeNull();
    expect(snap.applicationDeadline).toBe("2026-06-01T00:00:00.000Z");
  });

  it("doi JD chi tiet lam doi signature -> AI cham lai ho so cu", () => {
    const base = {
      title: "FE", level: "MIDDLE", minYearsExperience: 2,
      requiredSkills: ["React"], niceToHaveSkills: [],
    };
    const sigA = resumeEvaluationSignature(base, null);
    const sigB = resumeEvaluationSignature(
      { ...base, requirements: "Can tieng Anh giao tiep" },
      null,
    );
    const sigC = resumeEvaluationSignature(
      { ...base, salaryMin: 20 },
      null,
    );
    expect(sigB).not.toBe(sigA);
    expect(sigC).not.toBe(sigA);
  });

  it("updateJobForUser cap nhat truong JD moi", async () => {
    const ctx = await setup();
    const job = await createJob({ title: "Old JD", level: "MIDDLE" }, ctx.id);
    await updateJobForUser(job.id, ctx, {
      benefits: "Remote linh hoat",
      location: "Ha Noi",
      workType: "REMOTE" as const,
    });
    const saved = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved.benefits).toBe("Remote linh hoat");
    expect(saved.location).toBe("Ha Noi");
    expect(saved.workType).toBe("REMOTE");
  });
});
