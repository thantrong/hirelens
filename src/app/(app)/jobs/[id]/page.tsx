import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getJobForUser } from "@/services/job.service";
import { listApplicationsForUser } from "@/services/application.service";
import { JobStatusToggle } from "../job-status-toggle";
import { LinkButton } from "@/components/ui/link-button";
import {
  ApplicationStatusBadge,
  RecommendationBadge,
  JobStatusBadge,
  jobLevelLabel,
} from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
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

function skillsList(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : [];
}

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;

  const job = await getJobForUser(id, user);
  if (!job) notFound();

  const apps = await listApplicationsForUser(user, { jobId: id });
  const requiredSkills = skillsList(job.requiredSkills);
  const niceToHaveSkills = skillsList(job.niceToHaveSkills);
  const fmtDate = (d: Date) => new Date(d).toLocaleDateString("vi-VN");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">{job.title}</h1>
            <JobStatusBadge status={job.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {job.department ?? "—"} · {jobLevelLabel(job.level)} · tối thiểu{" "}
            {job.minYearsExperience} năm kinh nghiệm
          </p>
        </div>
        <div className="flex items-center gap-2">
          <LinkButton href={`/applications/new?jobId=${job.id}`} size="sm">
            <UserPlus className="size-4" /> Tải lên CV
          </LinkButton>
          <JobStatusToggle jobId={job.id} status={job.status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Mô tả công việc</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-line text-sm text-muted-foreground">
                {job.description || "Chưa có mô tả."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kỹ năng</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="mb-2 text-sm font-medium">Bắt buộc</p>
                {requiredSkills.length ? (
                  <div className="flex flex-wrap gap-2">
                    {requiredSkills.map((s) => (
                      <Badge key={s} variant="default">
                        {s}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Không có</p>
                )}
              </div>
              <div>
                <p className="mb-2 text-sm font-medium">Cộng điểm</p>
                {niceToHaveSkills.length ? (
                  <div className="flex flex-wrap gap-2">
                    {niceToHaveSkills.map((s) => (
                      <Badge key={s} variant="secondary">
                        {s}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Không có</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Thông tin chung</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Ngày tạo</span>
              <span>{fmtDate(job.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Số hồ sơ</span>
              <span>{job._count.applications}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Ứng viên</CardTitle>
          <LinkButton href={`/applications?jobId=${job.id}`} variant="ghost" size="sm">
            Xem tất cả
          </LinkButton>
        </CardHeader>
        <CardContent>
          {apps.items.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Chưa có ứng viên"
              description="Tải lên CV đầu tiên cho vị trí này."
              action={
                <LinkButton href={`/applications/new?jobId=${job.id}`} size="sm">
                  Tải lên CV
                </LinkButton>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ứng viên</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Khuyến nghị</TableHead>
                  <TableHead>Điểm</TableHead>
                  <TableHead>Ngày nộp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {apps.items.map((app) => (
                  <TableRow key={app.id}>
                    <TableCell>
                      <a
                        href={`/applications/${app.id}`}
                        className="font-medium hover:underline"
                      >
                        {app.candidate.fullName}
                      </a>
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
