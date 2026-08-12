import { requireUser } from "@/lib/session";
import { getDashboardStats } from "@/services/dashboard.service";
import { listApplicationsForUser } from "@/services/application.service";
import { ApplicationStatusSchema } from "@/domain/enums";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Briefcase, FolderOpen, UserPlus, Users } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();

  const [stats, recent] = await Promise.all([
    getDashboardStats(user),
    listApplicationsForUser(user, { page: 1, pageSize: 5, sort: "NEWEST" }),
  ]);

  const statusCounts = new Map(
    stats.applicationsByStatus.map((s) => [s.status, s.count]),
  );

  const cards = [
    { label: "Tổng tin tuyển dụng", value: stats.totalJobs, icon: Briefcase },
    { label: "Đang tuyển", value: stats.openJobs, icon: FolderOpen },
    { label: "Hồ sơ ứng viên", value: stats.totalApplications, icon: Users },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Tổng quan hoạt động tuyển dụng
          </p>
        </div>
        <LinkButton href="/applications/new">
          <UserPlus className="size-4" /> Thêm ứng viên
        </LinkButton>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent className="flex items-center gap-4 p-6">
              <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <c.icon className="size-5" />
              </span>
              <div>
                <p className="text-2xl font-bold">{c.value}</p>
                <p className="text-sm text-muted-foreground">{c.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Applications by status */}
      <Card>
        <CardHeader>
          <CardTitle>Hồ sơ theo trạng thái</CardTitle>
        </CardHeader>
        <CardContent>
          {stats.totalApplications === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có hồ sơ ứng viên nào.
            </p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {ApplicationStatusSchema.options.map((s) => {
                const count = statusCounts.get(s) ?? 0;
                return (
                  <div
                    key={s}
                    className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2"
                  >
                    <ApplicationStatusBadge status={s} />
                    <span className="text-sm font-semibold">{count}</span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent applications */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Ứng viên mới nhất</CardTitle>
          <LinkButton href="/applications" variant="ghost" size="sm">
            Xem tất cả
          </LinkButton>
        </CardHeader>
        <CardContent>
          {recent.items.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Chưa có ứng viên"
              description="Hãy tạo tin tuyển dụng và tải lên CV đầu tiên."
              action={
                <LinkButton href="/applications/new" size="sm">
                  Thêm ứng viên
                </LinkButton>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ứng viên</TableHead>
                  <TableHead>Vị trí</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Khuyến nghị</TableHead>
                  <TableHead>Điểm</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.items.map((app) => (
                  <TableRow key={app.id}>
                    <TableCell>
                      <a
                        href={`/applications/${app.id}`}
                        className="font-medium hover:underline"
                      >
                        {app.candidate.fullName}
                      </a>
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
