import { prisma } from "@/lib/prisma";
import { jobScope } from "@/services/job.service";
import type { AuthContext } from "@/services/job.service";
import {
  buildFunnelMetrics,
  type FunnelStageMetric,
  type OperationalView,
} from "@/domain/operational-dashboard";
import { operationalViewWhere } from "@/services/application.service";

export interface DashboardStats {
  totalJobs: number;
  openJobs: number;
  closedJobs: number;
  totalApplications: number;
  operational: Record<OperationalView, number>;
  funnel: FunnelStageMetric[];
}

// Dashboard tong quan cho Recruiter (scope theo createdById) / ADMIN (tat ca).
export async function getDashboardStats(user: AuthContext): Promise<DashboardStats> {
  const jobWhere = jobScope(user);
  const appWhere = { job: jobWhere };
  const countOperational = (view: OperationalView) =>
    prisma.application.count({
      where: { ...appWhere, AND: [operationalViewWhere(view)] },
    });

  const [
    totalJobs,
    openJobs,
    totalApplications,
    unviewed,
    processing,
    readyForReview,
    failed,
    shortlisted,
    interview,
    parsed,
    evaluated,
    viewed,
    reachedShortlist,
    reachedInterview,
  ] = await Promise.all([
    prisma.job.count({ where: jobWhere }),
    prisma.job.count({ where: { ...jobWhere, status: "OPEN" } }),
    prisma.application.count({ where: appWhere }),
    countOperational("UNVIEWED"),
    countOperational("PROCESSING"),
    countOperational("READY_FOR_REVIEW"),
    countOperational("FAILED"),
    countOperational("SHORTLISTED"),
    countOperational("INTERVIEW"),
    prisma.application.count({
      where: { ...appWhere, resumeFile: { is: { parseStatus: "SUCCESS" } } },
    }),
    prisma.application.count({
      where: { ...appWhere, evaluations: { some: { status: "SUCCESS" } } },
    }),
    prisma.application.count({
      where: { ...appWhere, firstViewedAt: { not: null } },
    }),
    prisma.application.count({
      where: { ...appWhere, decisions: { some: { decision: "SHORTLIST" } } },
    }),
    prisma.application.count({
      where: { ...appWhere, decisions: { some: { decision: "INTERVIEW" } } },
    }),
  ]);

  return {
    totalJobs,
    openJobs,
    closedJobs: totalJobs - openJobs,
    totalApplications,
    operational: {
      UNVIEWED: unviewed,
      PROCESSING: processing,
      READY_FOR_REVIEW: readyForReview,
      FAILED: failed,
      SHORTLISTED: shortlisted,
      INTERVIEW: interview,
    },
    funnel: buildFunnelMetrics({
      RECEIVED: totalApplications,
      PARSED: parsed,
      EVALUATED: evaluated,
      VIEWED: viewed,
      SHORTLISTED: reachedShortlist,
      INTERVIEW: reachedInterview,
    }),
  };
}
