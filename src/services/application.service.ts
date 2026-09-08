import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { canTransition } from "@/domain/transitions";
import { ApplicationStatusSchema, FitRecommendationSchema, type ApplicationStatus } from "@/domain/enums";
import { z } from "zod";
import type { CandidateInput } from "@/services/candidate.service";
import type { AuthContext } from "@/services/job.service";
import { fileStorage } from "@/infrastructure/storage/file-storage";
import { validateResumeFile, type ResumeFileInput } from "@/services/resume.service";
import {
  OperationalViewSchema,
  type OperationalView,
} from "@/domain/operational-dashboard";
import { parseResumeJobKey } from "@/domain/jobs";
import { enqueueJob } from "@/infrastructure/queue/job.repository";
import { enqueueResumeParse } from "@/infrastructure/queue/job-queue";
import type { QueueJob as QueueJobRow } from "@/generated/prisma/client";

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
  operationalView: OperationalViewSchema.optional(),
  search: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["SCORE", "NEWEST"]).optional(),
});
export type ListApplicationsQuery = z.infer<typeof ListApplicationsQuerySchema>;

// Cac nhom van hanh duoc suy ra tu bang hien tai, khong phai pipeline status moi.
export function operationalViewWhere(
  view: OperationalView,
): Prisma.ApplicationWhereInput {
  switch (view) {
    case "UNVIEWED":
      return { firstViewedAt: null };
    case "PROCESSING":
      return {
        OR: [
          { resumeFile: { is: { parseStatus: "PENDING" } } },
          { evaluations: { some: { status: "PENDING" } } },
        ],
      };
    case "READY_FOR_REVIEW":
      return { status: "SCREENED" };
    case "FAILED":
      return {
        OR: [
          { resumeFile: { is: { parseStatus: "FAILED" } } },
          {
            status: "PARSED",
            evaluations: {
              some: { status: "FAILED" },
              none: { status: "PENDING" },
            },
          },
        ],
      };
    case "SHORTLISTED":
      return { status: "SHORTLISTED" };
    case "INTERVIEW":
      return { status: "INTERVIEW" };
  }
}

// Upload flow (theo review Codex): Candidate -> Application -> ResumeFile.
// Atomic: luu file disk truoc (khong rollback disk duoc), sau do tao
// Candidate + Application + ResumeFile + QueueJob(PARSE_RESUME) trong 1 DB
// transaction. Neu transaction that bai -> xoa file disk da luu.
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

      // Moi CV/application co Candidate snapshot rieng. Contact trung lap duoc
      // phep va khong duoc dung de ngam merge hai ho so.
      const cand = await tx.candidate.create({
        data: {
          fullName: input.candidate.fullName,
          email: input.candidate.email ?? null,
          phone: input.candidate.phone ?? null,
          location: input.candidate.location ?? null,
          linkedinUrl: input.candidate.linkedinUrl ?? null,
          githubUrl: input.candidate.githubUrl ?? null,
          portfolioUrl: input.candidate.portfolioUrl ?? null,
        },
      });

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

      // Enqueue parse ATOMIC voi Application/ResumeFile (Phase 5.2): neu enqueue
      // that bai, toan bo transaction rollback -> khong so luong Application bi
      // "mo coc" thieu job. Durable row dam bao viec recover duoc khi crash.
      await enqueueJob({
        type: "PARSE_RESUME",
        payload: { applicationId: app.id },
        idempotencyKey: parseResumeJobKey(app.id),
        tx,
      });

      return app;
    });
  } catch (e) {
    // Rollback disk neu DB transaction that bai
    await fileStorage.delete(stored.key).catch(() => {});
    throw e;
  }
}

// Upload: tao Application + durable PARSE_RESUME job. Tra ve ngay trang thai
// queued (khong await parse/AI). Route co the goi scheduleLocalDrain best-effort
// sau khi durable row ton tai.
export async function uploadApplication(
  input: CreateApplicationWithResumeInput,
): Promise<{ application: Awaited<ReturnType<typeof createApplicationWithResume>>; parseJob: QueueJobRow }> {
  const application = await createApplicationWithResume(input);
  // createApplicationWithResume da enqueue parse trong cung tx; doc lai row de
  // tra jobId ve UI (idempotent reuse).
  const parseJob = await enqueueResumeParse(application.id);
  return { application, parseJob };
}

// Application access di qua Job (RBAC single-tenant).
export async function listApplicationsForUser(user: AuthContext, query: Partial<ListApplicationsQuery>) {
  const { jobId, status, recommendation, operationalView, search, sort } = query;
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;

  const jobWhere: Prisma.JobWhereInput =
    user.role === "ADMIN" ? {} : { createdById: user.id };
  const where: Prisma.ApplicationWhereInput = { job: jobWhere };
  if (jobId) where.jobId = jobId;
  if (status) where.status = status;
  if (recommendation) where.currentRecommendation = recommendation;
  if (operationalView) where.AND = [operationalViewWhere(operationalView)];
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
      evaluations: {
        orderBy: [{ isCurrent: "desc" }, { createdAt: "desc" }],
      },
      decisions: { orderBy: { createdAt: "desc" } },
      notes: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { id: true, name: true } } },
      },
      outboundEmails: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
  if (!app) return null;
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) return null;
  return app;
}

// Chi trang chi tiet goi ham nay. Cac read service/API khac van hoan toan read-only.
// updateMany co dieu kien firstViewedAt=null giu first viewer on dinh khi co race.
export async function markApplicationViewedForUser(
  appId: string,
  user: AuthContext,
  viewedAt = new Date(),
) {
  const accessWhere: Prisma.ApplicationWhereInput = {
    id: appId,
    ...(user.role === "ADMIN" ? {} : { job: { createdById: user.id } }),
  };
  const [, lastView] = await prisma.$transaction([
    prisma.application.updateMany({
      where: { ...accessWhere, firstViewedAt: null },
      data: {
        firstViewedAt: viewedAt,
        firstViewedById: user.id,
      },
    }),
    prisma.application.updateMany({
      where: accessWhere,
      data: { lastViewedAt: viewedAt },
    }),
  ]);
  if (lastView.count === 0) throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
}

export async function deleteApplicationForUser(
  appId: string,
  user: AuthContext,
) {
  const app = await prisma.application.findUnique({
    where: { id: appId },
    select: {
      candidateId: true,
      resumeFile: { select: { storageKey: true } },
      job: { select: { createdById: true } },
    },
  });
  if (!app) throw new Error("APP_NOT_FOUND");
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) {
    throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  }

  await prisma.$transaction(async (tx) => {
    await tx.application.delete({ where: { id: appId } });
    const remaining = await tx.application.count({
      where: { candidateId: app.candidateId },
    });
    if (remaining === 0) {
      await tx.candidate.delete({ where: { id: app.candidateId } });
    }
  });
  const sharedByInbound = app.resumeFile?.storageKey
    ? await prisma.emailAttachment.count({
        where: { storageKey: app.resumeFile.storageKey },
      })
    : 0;
  if (app.resumeFile?.storageKey && sharedByInbound === 0) {
    await fileStorage.delete(app.resumeFile.storageKey).catch((error) => {
      console.error(
        "[application] Could not remove resume file after application deletion:",
        error instanceof Error ? error.message : error,
      );
    });
  }
  return { id: appId };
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

// ---------------------------------------------------------------------------
// Kanban pipeline board (Phase 6): du lieu nhe cho keo tha doi trang thai HR.
// Chi lay truong can thiet; gom theo status o client.
// ---------------------------------------------------------------------------
export interface BoardCard {
  id: string;
  candidateName: string;
  candidateEmail: string | null;
  jobTitle: string;
  status: string;
  recommendation: string;
  score: number | null;
  createdAt: Date;
}

export async function listBoardApplications(
  user: AuthContext,
): Promise<BoardCard[]> {
  const items = await prisma.application.findMany({
    where:
      user.role === "ADMIN" ? {} : { job: { createdById: user.id } },
    select: {
      id: true,
      status: true,
      currentScore: true,
      currentRecommendation: true,
      createdAt: true,
      candidate: { select: { fullName: true, email: true } },
      job: { select: { title: true } },
    },
    orderBy: [{ currentScore: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 500,
  });
  return items.map((item) => ({
    id: item.id,
    candidateName: item.candidate.fullName,
    candidateEmail: item.candidate.email,
    jobTitle: item.job.title,
    status: item.status,
    recommendation: item.currentRecommendation,
    score: item.currentScore,
    createdAt: item.createdAt,
  }));
}
