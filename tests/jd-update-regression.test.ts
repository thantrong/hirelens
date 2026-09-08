// Regression: PATCH khong gui level phong khong duoc reset ve MIDDLE.
// (UpdateJobInputSchema ke thua level.default("MIDDLE") tu Create -> moi lan
// update chi sua 1 truong khac cung lam doi cap bac cua tin.)
import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { createJob, updateJobForUser } from "@/services/job.service";
import { resetDb, createUser, authCtx } from "./helpers";
import type { AuthContext } from "@/services/job.service";

describe("update job giu nguyen truong khong gui len", () => {
  it("PATCH chi sua benefits -> level INTERN giu nguyen", async () => {
    await resetDb();
    const recruiter = await createUser("jd-fix@test.dev", "RECRUITER");
    const ctx: AuthContext = authCtx(recruiter);
    const job = await createJob(
      { title: "Intern Backend Developer", level: "INTERN" },
      ctx.id,
    );
    await updateJobForUser(job.id, ctx, { benefits: "Phu cap theo nang luc" });
    const saved = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved.level).toBe("INTERN"); // truoc khi fix: bi don thanh MIDDLE
    expect(saved.benefits).toBe("Phu cap theo nang luc");
  });
});
