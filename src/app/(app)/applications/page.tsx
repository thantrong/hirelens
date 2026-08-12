import { requireUser } from "@/lib/session";
import {
  listApplicationsForUser,
  ListApplicationsQuerySchema,
} from "@/services/application.service";
import { listJobs } from "@/services/job.service";
import { ApplicationsFilters } from "./applications-filters";
import { Pagination } from "@/components/pagination";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ApplicationStatusBadge,
  RecommendationBadge,
} from "@/components/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UserPlus, Users } from "lucide-react";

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
    if (query.search) p.set("search", query.search);
    if (query.sort && query.sort !== "SCORE") p.set("sort", query.sort);
    p.set("page", String(page));
    return `/applications?${p.toString()}`;
  };

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const fmtDate = (d: Date) => new Date(d).toLocaleDateString("vi-VN");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Ứng viên</h1>
          <p className="text-sm text-muted-foreground">
            Bảng xếp hạng và quản lý hồ sơ ({result.total} hồ sơ)
          </p>
        </div>
        <LinkButton href="/applications/new">
          <UserPlus className="size-4" /> Thêm ứng viên
        </LinkButton>
      </div>

      <ApplicationsFilters
        jobs={jobs.map((j) => ({ id: j.id, title: j.title }))}
        initial={{
          jobId: query.jobId,
          status: query.status,
          recommendation: query.recommendation,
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
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table className="rounded-none border-0">
            <TableHeader>
              <TableRow>
                <TableHead>Ứng viên</TableHead>
                <TableHead>Vị trí</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Khuyến nghị</TableHead>
                <TableHead>Điểm</TableHead>
                <TableHead>Ngày nộp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.items.map((app) => (
                <TableRow key={app.id}>
                  <TableCell>
                    <a
                      href={`/applications/${app.id}`}
                      className="font-medium hover:underline"
                    >
                      {app.candidate.fullName}
                    </a>
                    {app.candidate.email && (
                      <p className="text-xs text-muted-foreground">
                        {app.candidate.email}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {app.job.title}
                  </TableCell>
                  <TableCell>
                    <ApplicationStatusBadge status={app.status} />
                  </TableCell>
                  <TableCell>
                    <RecommendationBadge
                      recommendation={app.currentRecommendation}
                    />
                  </TableCell>
                  <TableCell>
                    {app.currentScore !== null ? app.currentScore : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {fmtDate(app.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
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
