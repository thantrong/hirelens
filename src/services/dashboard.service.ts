import { prisma } from "@/lib/prisma";
import { jobScope } from "@/services/job.service";
import type { AuthContext } from "@/services/job.service";
import type { ApplicationStatus } from "@/domain/enums";

export interface DashboardStats {
  totalJobs: number;
  openJobs: number;
  closedJobs: number;
  totalApplications: number;
  applicationsByStatus: Array<{ status: ApplicationStatus; count: number }>;
}

// Dashboard tong quan cho Recruiter (scope theo createdById) / ADMIN (tat ca).
export async function getDashboardStats(user: AuthContext): Promise<DashboardStats> {
  const jobWhere = jobScope(user);
  const appWhere = { job: jobWhere };

  const [totalJobs, openJobs, totalApplications, byStatus] = await Promise.all([
    prisma.job.count({ where: jobWhere }),
    prisma.job.count({ where: { ...jobWhere, status: "OPEN" } }),
    prisma.application.count({ where: appWhere }),
    prisma.application.groupBy({
      by: ["status"],
      _count: { _all: true },
      where: appWhere,
    }),
  ]);

  return {
    totalJobs,
    openJobs,
    closedJobs: totalJobs - openJobs,
    totalApplications,
    applicationsByStatus: byStatus.map((g) => ({
      status: g.status as ApplicationStatus,
      count: g._count._all,
    })),
  };
}
