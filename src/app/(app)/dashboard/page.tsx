import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDashboardStats } from "@/services/dashboard.service";
import { listApplicationsForUser } from "@/services/application.service";
import type { FunnelStage, OperationalView } from "@/domain/operational-dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { EmptyState } from "@/components/ui/empty-state";
import { ApplicationStatusBadge, RecommendationBadge } from "@/components/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertCircle,
  ArrowUpRight,
  Briefcase,
  CalendarCheck,
  CheckCheck,
  ClipboardCheck,
  EyeOff,
  FolderOpen,
  LoaderCircle,
  Mail,
  UserPlus,
  Users,
} from "lucide-react";

export const dynamic = "force-dynamic";

const FUNNEL_LABELS: Record<FunnelStage, string> = {
  RECEIVED: "Tiếp nhận",
  PARSED: "Đọc CV thành công",
  EVALUATED: "AI đã đánh giá",
  VIEWED: "HR đã xem",
  SHORTLISTED: "Đã shortlist",
  INTERVIEW: "Đến phỏng vấn",
};

const FUNNEL_TONES: Record<FunnelStage, { text: string; bar: string; soft: string }> = {
  RECEIVED: { text: "text-sky-700", bar: "bg-sky-500", soft: "bg-sky-50" },
  PARSED: { text: "text-cyan-700", bar: "bg-cyan-500", soft: "bg-cyan-50" },
  EVALUATED: { text: "text-blue-700", bar: "bg-blue-600", soft: "bg-blue-50" },
  VIEWED: { text: "text-amber-700", bar: "bg-amber-500", soft: "bg-amber-50" },
  SHORTLISTED: { text: "text-emerald-700", bar: "bg-emerald-500", soft: "bg-emerald-50" },
  INTERVIEW: { text: "text-rose-700", bar: "bg-rose-500", soft: "bg-rose-50" },
};

export default async function DashboardPage() {
  const user = await requireUser();
  const [stats, recent] = await Promise.all([
    getDashboardStats(user),
    listApplicationsForUser(user, { page: 1, pageSize: 5, sort: "NEWEST" }),
  ]);

  const summaryCards = [
    { label: "Tổng tin tuyển dụng", value: stats.totalJobs, icon: Briefcase, tone: "bg-sky-50 text-sky-700" },
    { label: "Đang tuyển", value: stats.openJobs, icon: FolderOpen, tone: "bg-emerald-50 text-emerald-700" },
    { label: "Hồ sơ ứng viên", value: stats.totalApplications, icon: Users, tone: "bg-amber-50 text-amber-700" },
  ];

  const operationalCards: Array<{
    view: OperationalView;
    label: string;
    description: string;
    icon: typeof EyeOff;
    tone: string;
  }> = [
    { view: "UNVIEWED", label: "Chưa xem", description: "Hồ sơ mới cần mở", icon: EyeOff, tone: "text-sky-700 bg-sky-50" },
    { view: "PROCESSING", label: "Đang xử lý", description: "Đang đọc hoặc đánh giá", icon: LoaderCircle, tone: "text-blue-700 bg-blue-50" },
    { view: "READY_FOR_REVIEW", label: "Sẵn sàng duyệt", description: "Đã có kết quả sàng lọc", icon: ClipboardCheck, tone: "text-emerald-700 bg-emerald-50" },
    { view: "FAILED", label: "Cần xử lý lỗi", description: "Đọc hoặc đánh giá lỗi", icon: AlertCircle, tone: "text-red-700 bg-red-50" },
    { view: "SHORTLISTED", label: "Đã shortlist", description: "HR đã chọn vào danh sách", icon: CheckCheck, tone: "text-teal-700 bg-teal-50" },
    { view: "INTERVIEW", label: "Phỏng vấn", description: "Đang ở vòng phỏng vấn", icon: CalendarCheck, tone: "text-amber-700 bg-amber-50" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-primary">HireLens</p>
          <h1 className="text-2xl font-bold tracking-normal">Tổng quan tuyển dụng</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi hồ sơ mới, tiến độ xử lý và các việc HR cần ưu tiên.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <LinkButton href="/emails" variant="outline">
            <Mail className="size-4" /> Thư đã gửi
          </LinkButton>
          <LinkButton href="/applications/new">
            <UserPlus className="size-4" /> Thêm ứng viên
          </LinkButton>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            {summaryCards.map((card) => (
              <Card key={card.label}>
                <CardContent className="flex items-center gap-3 p-4">
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-md ${card.tone}`}>
                    <card.icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-2xl font-bold tabular-nums">{card.value}</p>
                    <p className="truncate text-xs text-muted-foreground">{card.label}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <section aria-labelledby="operational-heading" className="space-y-3">
            <div>
              <h2 id="operational-heading" className="text-lg font-semibold">Hàng đợi vận hành</h2>
              <p className="text-sm text-muted-foreground">Mở nhanh đúng nhóm hồ sơ cần xử lý.</p>
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              {operationalCards.map((metric) => (
                <Link
                  key={metric.view}
                  href={`/applications?operationalView=${metric.view}`}
                  aria-label={`${metric.label}: ${stats.operational[metric.view]} hồ sơ`}
                  className="group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Card className="h-full min-h-32 transition-colors group-hover:border-primary/40">
                    <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-md ${metric.tone}`}>
                          <metric.icon className="size-4" aria-hidden="true" />
                        </span>
                        <span className="text-2xl font-bold tabular-nums">{stats.operational[metric.view]}</span>
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{metric.label}</p>
                          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{metric.description}</p>
                        </div>
                        <ArrowUpRight className="mb-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </section>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Ứng viên mới nhất</CardTitle>
              <LinkButton href="/applications" variant="ghost" size="sm">Xem tất cả</LinkButton>
            </CardHeader>
            <CardContent>
              {recent.items.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="Chưa có ứng viên"
                  description="Hãy tạo tin tuyển dụng và tải lên CV đầu tiên."
                  action={<LinkButton href="/applications/new" size="sm">Thêm ứng viên</LinkButton>}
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
                          <a href={`/applications/${app.id}`} className="font-medium hover:underline">
                            {app.candidate.fullName}
                          </a>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{app.job.title}</TableCell>
                        <TableCell><ApplicationStatusBadge status={app.status} /></TableCell>
                        <TableCell><RecommendationBadge recommendation={app.currentRecommendation} /></TableCell>
                        <TableCell className="font-semibold tabular-nums">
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

        <aside className="self-start lg:sticky lg:top-24" aria-labelledby="funnel-heading">
          <Card>
            <CardHeader className="border-b border-border pb-4">
              <div className="flex items-center justify-between gap-3">
                <CardTitle id="funnel-heading">Tỷ lệ xử lý</CardTitle>
                <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold tabular-nums text-muted-foreground">
                  {stats.totalApplications} CV
                </span>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Tỷ lệ trên tổng hồ sơ đã tiếp nhận.
              </p>
            </CardHeader>
            <CardContent className="space-y-1 p-3 sm:p-4">
              {stats.funnel.map((stage) => {
                const tone = FUNNEL_TONES[stage.stage];
                return (
                  <div key={stage.stage} className={`rounded-md p-3 ${tone.soft}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{FUNNEL_LABELS[stage.stage]}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{stage.count} hồ sơ</p>
                      </div>
                      <span className={`text-xl font-bold tabular-nums ${tone.text}`}>
                        {stage.rate}%
                      </span>
                    </div>
                    <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/80" aria-hidden="true">
                      <div
                        className={`h-full rounded-full ${tone.bar}`}
                        style={{ width: `${Math.min(stage.rate, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              {stats.totalApplications === 0 && (
                <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                  Tỷ lệ sẽ xuất hiện khi có hồ sơ đầu tiên.
                </p>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
