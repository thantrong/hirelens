import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { JobLevelSchema, JobStatusSchema } from "@/domain/enums";
import { Prisma } from "@/generated/prisma/client";

export interface AuthContext {
  id: string;
  role: string;
}

export const CreateJobInputSchema = z.object({
  title: z.string().min(1, "title bat buoc"),
  department: z.string().optional(),
  level: JobLevelSchema.default("MIDDLE"),
  description: z.string().optional(),
  requiredSkills: z.array(z.string()).optional(),
  niceToHaveSkills: z.array(z.string()).optional(),
  minYearsExperience: z.number().int().min(0).optional(),
});
export type CreateJobInput = z.infer<typeof CreateJobInputSchema>;

export const UpdateJobInputSchema = CreateJobInputSchema.partial().extend({
  status: JobStatusSchema.optional(),
});
export type UpdateJobInput = z.infer<typeof UpdateJobInputSchema>;

// P2.1: Zod validate query filter - invalid tra 400, khong tra 500.
export const ListJobsQuerySchema = z.object({
  status: JobStatusSchema.optional(),
  search: z.string().max(200).optional(),
});
export type ListJobsQuery = z.infer<typeof ListJobsQuerySchema>;

// RBAC (single-tenant MVP): RECRUITER chi thay Job minh tao; ADMIN thay tat ca.
export function jobScope(user: AuthContext): Prisma.JobWhereInput {
  return user.role === "ADMIN" ? {} : { createdById: user.id };
}

// P1.3: listJobs chi nhan query DA VALIDATE (typed). Khong con nhan chuoi
// status bat ky -> khong the gay PrismaClientValidationError tu filter.
export async function listJobs(
  user: AuthContext,
  query: Partial<ListJobsQuery> = {},
) {
  const where: Prisma.JobWhereInput = jobScope(user);
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { title: { contains: query.search, mode: "insensitive" } },
      { department: { contains: query.search, mode: "insensitive" } },
    ];
  }
  return prisma.job.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { applications: true } } },
  });
}

export async function getJobForUser(jobId: string, user: AuthContext) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { _count: { select: { applications: true } } },
  });
  if (!job) return null;
  if (user.role !== "ADMIN" && job.createdById !== user.id) return null;
  return job;
}

export async function createJob(input: CreateJobInput, userId: string) {
  const data = CreateJobInputSchema.parse(input);
  return prisma.job.create({
    data: {
      title: data.title,
      department: data.department ?? null,
      level: data.level,
      description: data.description ?? null,
      requiredSkills: data.requiredSkills ? JSON.parse(JSON.stringify(data.requiredSkills)) : undefined,
      niceToHaveSkills: data.niceToHaveSkills ? JSON.parse(JSON.stringify(data.niceToHaveSkills)) : undefined,
      minYearsExperience: data.minYearsExperience ?? 0,
      createdById: userId,
    },
  });
}

export async function updateJobForUser(
  jobId: string,
  user: AuthContext,
  input: UpdateJobInput,
) {
  const job = await getJobForUser(jobId, user);
  if (!job) throw new Error("JOB_NOT_FOUND_OR_FORBIDDEN");
  const data = UpdateJobInputSchema.parse(input);
  return prisma.job.update({
    where: { id: jobId },
    data: {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.department !== undefined && { department: data.department }),
      ...(data.level !== undefined && { level: data.level }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.requiredSkills !== undefined && {
        requiredSkills: JSON.parse(JSON.stringify(data.requiredSkills)),
      }),
      ...(data.niceToHaveSkills !== undefined && {
        niceToHaveSkills: JSON.parse(JSON.stringify(data.niceToHaveSkills)),
      }),
      ...(data.minYearsExperience !== undefined && { minYearsExperience: data.minYearsExperience }),
      ...(data.status !== undefined && { status: data.status }),
    },
  });
}

export async function setJobStatus(
  jobId: string,
  user: AuthContext,
  status: "OPEN" | "CLOSED",
) {
  const job = await getJobForUser(jobId, user);
  if (!job) throw new Error("JOB_NOT_FOUND_OR_FORBIDDEN");
  return prisma.job.update({ where: { id: jobId }, data: { status } });
}

// P1.3: Parse search params tu Jobs page. Invalid value (vd status=INVALID) ->
// tra ve safe defaults ({}), khong bao gio dua vao Prisma. Page dung ham nay
// thay vi truyen raw searchParams.
export function parseJobsQuery(sp: {
  status?: string;
  search?: string;
}): Partial<ListJobsQuery> {
  const parsed = ListJobsQuerySchema.safeParse({
    status: sp.status || undefined,
    search: sp.search || undefined,
  });
  return parsed.success ? parsed.data : {};
}
