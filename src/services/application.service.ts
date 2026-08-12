import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { canTransition } from "@/domain/transitions";
import { ApplicationStatusSchema, FitRecommendationSchema, type ApplicationStatus } from "@/domain/enums";
import { z } from "zod";
import type { CandidateInput } from "@/services/candidate.service";
import type { AuthContext } from "@/services/job.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { validateResumeFile, type ResumeFileInput } from "@/services/resume.service";

export interface CreateApplicationWithResumeInput {
  jobId: string;
  user: AuthContext;
  source?: string;
  candidate: CandidateInput;
  resume: ResumeFileInput;
}

// P2.1: Zod validate query filter - invalid tra 400, khong tra 500.
export const ListApplicationsQuerySchema = z.object({
  jobId: z.string().min(1).max(100).optional(), // cuid, khong phai uuid
  status: ApplicationStatusSchema.optional(),
  recommendation: FitRecommendationSchema.optional(),
  search: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["SCORE", "NEWEST"]).optional(),
});
export type ListApplicationsQuery = z.infer<typeof ListApplicationsQuerySchema>;

// Upload flow (theo review Codex): Candidate -> Application -> ResumeFile.
// Atomic: luu file disk truoc (khong rollback disk duoc), sau do tao
// Candidate + Application + ResumeFile trong 1 DB transaction.
// Neu transaction that bai -> xoa file disk da luu.
export async function createApplicationWithResume(input: CreateApplicationWithResumeInput) {
  // P1.4 + P2.3: resume bat buoc, validate type+size+magic bytes truoc.
  validateResumeFile(input.resume);
  const stored = await fileStorage.save({
    fileName: input.resume.name,
    buffer: input.resume.buffer,
    mimeType: input.resume.type,
  });

  try {
    return await prisma.$transaction(async (tx) => {
      // Kiem tra Job + scope + trang thai
      const job = await tx.job.findUnique({ where: { id: input.jobId } });
      if (!job) throw new Error("JOB_NOT_FOUND");
      if (input.user.role !== "ADMIN" && job.createdById !== input.user.id) throw new Error("FORBIDDEN");
      if (job.status !== "OPEN") throw new Error("JOB_CLOSED");

      // Dedup Candidate theo email (ADR-006)
      let cand = input.candidate.email
        ? await tx.candidate.findUnique({ where: { email: input.candidate.email } })
        : null;
      if (!cand) {
        cand = await tx.candidate.create({
          data: {
            fullName: input.candidate.fullName,
            email: input.candidate.email ?? null,
            phone: input.candidate.phone ?? null,
            location: input.candidate.location ?? null,
          },
        });
      }

      const app = await tx.application.create({
        data: {
          jobId: input.jobId,
          candidateId: cand.id,
          source: input.source ?? null,
          status: "UPLOADED",
        },
        include: { candidate: true },
      });

      await tx.resumeFile.create({
        data: {
          applicationId: app.id,
          fileName: input.resume.name,
          storageKey: stored.key,
          fileType: input.resume.type,
          fileSize: input.resume.size,
          parseStatus: "PENDING",
          uploadedById: input.user.id,
        },
      });

      return app;
    });
  } catch (e) {
    // Rollback disk neu DB transaction that bai
    await fileStorage.delete(stored.key).catch(() => {});
    throw e;
  }
}

// Application access di qua Job (RBAC single-tenant).
export async function listApplicationsForUser(user: AuthContext, query: Partial<ListApplicationsQuery>) {
  const { jobId, status, recommendation, search, sort } = query;
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;

  const jobWhere: Prisma.JobWhereInput =
    user.role === "ADMIN" ? {} : { createdById: user.id };
  const where: Prisma.ApplicationWhereInput = { job: jobWhere };
  if (jobId) where.jobId = jobId;
  if (status) where.status = status;
  if (recommendation) where.currentRecommendation = recommendation;
  if (search) {
    where.candidate = {
      OR: [
        { fullName: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ],
    };
  }

  const [items, total] = await Promise.all([
    prisma.application.findMany({
      where,
      include: {
        candidate: true,
        job: { select: { id: true, title: true } },
        resumeFile: { select: { id: true, parseStatus: true, fileName: true } },
      },
      orderBy:
        sort === "NEWEST"
          ? [{ createdAt: "desc" }]
          : [{ currentScore: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.application.count({ where }),
  ]);

  return { items, total, page, pageSize };
}

export async function getApplicationForUser(appId: string, user: AuthContext) {
  const app = await prisma.application.findUnique({
    where: { id: appId },
    include: {
      candidate: true,
      job: true,
      resumeFile: true,
      evaluations: { orderBy: { createdAt: "desc" } },
      decisions: { orderBy: { createdAt: "desc" } },
      notes: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { id: true, name: true } } },
      },
    },
  });
  if (!app) return null;
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) return null;
  return app;
}

// P1.2: HR path - actor co dinh "hr". Chi cho phep transition den HR status.
// Khong nhan actor tu client.
export async function transitionApplicationStatus(
  appId: string,
  user: AuthContext,
  to: ApplicationStatus,
) {
  const parsed = ApplicationStatusSchema.parse(to);
  const app = await getApplicationForUser(appId, user);
  if (!app) throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  if (!canTransition(app.status, parsed, "hr")) throw new Error("INVALID_TRANSITION");
  return prisma.application.update({ where: { id: appId }, data: { status: parsed } });
}

// P1.2: System path - CHI goi tu internal parser/evaluation workflow (Phase 3/4).
// Khong co route public nao toi ham nay.
export async function transitionApplicationStatusSystem(appId: string, to: ApplicationStatus) {
  const parsed = ApplicationStatusSchema.parse(to);
  const app = await prisma.application.findUnique({ where: { id: appId }, select: { status: true } });
  if (!app) throw new Error("APP_NOT_FOUND");
  if (!canTransition(app.status, parsed, "system")) throw new Error("INVALID_TRANSITION");
  return prisma.application.update({ where: { id: appId }, data: { status: parsed } });
}

export async function addNote(appId: string, user: AuthContext, content: string) {
  const app = await getApplicationForUser(appId, user);
  if (!app) throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  if (!content.trim()) throw new Error("CONTENT_REQUIRED");
  return prisma.recruiterNote.create({
    data: { applicationId: appId, authorId: user.id, content: content.trim() },
  });
}
