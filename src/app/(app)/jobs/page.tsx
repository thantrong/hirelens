import { requireUser } from "@/lib/session";
import { listJobs, parseJobsQuery } from "@/services/job.service";
import { JobFilters } from "./job-filters";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/empty-state";
import { JobStatusBadge, jobLevelLabel } from "@/components/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Briefcase, Plus } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; search?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const query = parseJobsQuery(sp);
  const jobs = await listJobs(user, query);

  const fmtDate = (d: Date) => new Date(d).toLocaleDateString("vi-VN");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Tin tuyển dụng</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý các vị trí đang tuyển
          </p>
        </div>
        <LinkButton href="/jobs/new">
          <Plus className="size-4" /> Tạo tin tuyển dụng
        </LinkButton>
      </div>

      <JobFilters initialStatus={query.status ?? ""} initialSearch={query.search ?? ""} />

      {jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="Chưa có tin tuyển dụng"
          description="Tạo tin tuyển dụng đầu tiên để bắt đầu nhận hồ sơ."
          action={
            <LinkButton href="/jobs/new" size="sm">
              Tạo tin tuyển dụng
            </LinkButton>
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tiêu đề</TableHead>
              <TableHead>Phòng ban</TableHead>
              <TableHead>Cấp bậc</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Số hồ sơ</TableHead>
              <TableHead>Ngày tạo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {jobs.map((job) => (
              <TableRow key={job.id}>
                <TableCell>
                  <a
                    href={`/jobs/${job.id}`}
                    className="font-medium hover:underline"
                  >
                    {job.title}
                  </a>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {job.department ?? "—"}
                </TableCell>
                <TableCell>{jobLevelLabel(job.level)}</TableCell>
                <TableCell>
                  <JobStatusBadge status={job.status} />
                </TableCell>
                <TableCell>{job._count.applications}</TableCell>
                <TableCell className="text-muted-foreground">
                  {fmtDate(job.createdAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
