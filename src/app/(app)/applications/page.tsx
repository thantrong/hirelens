import { requireUser } from "@/lib/session";
import {
  listApplicationsForUser,
  ListApplicationsQuerySchema,
} from "@/services/application.service";
import { listJobs } from "@/services/job.service";
import { ApplicationsFilters } from "./applications-filters";
import { ApplicationsTable } from "./applications-table";
import { Pagination } from "@/components/pagination";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/empty-state";
import { FileBarChart, KanbanSquare, UserPlus, Users } from "lucide-react";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const get = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? String(v[0]) : v ?? undefined;
  };

  let query;
  try {
    query = ListApplicationsQuerySchema.parse({
      jobId: get("jobId"),
      status: get("status"),
      recommendation: get("recommendation"),
      operationalView: get("operationalView"),
      search: get("search"),
      page: get("page"),
      pageSize: get("pageSize"),
      sort: get("sort"),
    });
  } catch {
    query = ListApplicationsQuerySchema.parse({});
  }

  const [result, jobs] = await Promise.all([
    listApplicationsForUser(user, query),
    listJobs(user, {}),
  ]);

  const buildHref = (page: number) => {
    const p = new URLSearchParams();
    if (query.jobId) p.set("jobId", query.jobId);
    if (query.status) p.set("status", query.status);
    if (query.recommendation) p.set("recommendation", query.recommendation);
    if (query.operationalView) p.set("operationalView", query.operationalView);
    if (query.search) p.set("search", query.search);
    if (query.sort && query.sort !== "SCORE") p.set("sort", query.sort);
    p.set("page", String(page));
    return `/applications?${p.toString()}`;
  };

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-primary">Tuyển dụng</p>
          <h1 className="text-2xl font-bold tracking-normal">Ứng viên</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi, so sánh và xử lý {result.total} hồ sơ ứng tuyển
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton
            href="/applications/board"
            variant="outline"
          >
            <KanbanSquare className="size-4" /> Bảng pipeline
          </LinkButton>
          <LinkButton href="/reports">
            <FileBarChart className="size-4" /> Báo cáo
          </LinkButton>
          <LinkButton href="/applications/new">
            <UserPlus className="size-4" /> Thêm ứng viên
          </LinkButton>
        </div>
      </div>

      <ApplicationsFilters
        jobs={jobs.map((j) => ({ id: j.id, title: j.title }))}
        initial={{
          jobId: query.jobId,
          status: query.status,
          recommendation: query.recommendation,
          operationalView: query.operationalView,
          search: query.search,
          sort: query.sort,
        }}
      />

      {result.items.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Không có ứng viên"
          description="Thử xóa bộ lọc hoặc tải lên hồ sơ mới."
          action={
            <LinkButton href="/applications/new" size="sm">
              Thêm ứng viên
            </LinkButton>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[0_1px_2px_rgba(24,35,33,0.04)]">
          <ApplicationsTable
            items={result.items.map((app) => ({
              id: app.id,
              candidateName: app.candidate.fullName,
              candidateEmail: app.candidate.email,
              jobTitle: app.job.title,
              status: app.status,
              recommendation: app.currentRecommendation,
              score: app.currentScore,
              createdAt: app.createdAt.toISOString(),
            }))}
          />
          <Pagination
            page={query.page}
            totalPages={totalPages}
            buildHref={buildHref}
          />
        </div>
      )}
    </div>
  );
}
