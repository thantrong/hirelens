import Link from "next/link";
import { Inbox } from "lucide-react";
import { requireUser } from "@/lib/session";
import { listJobs } from "@/services/job.service";
import { listInboundEmails } from "@/services/inbound-email.service";
import { InboundViewSchema, type InboundView } from "@/domain/inbound-email";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { AssignInboundForm, SyncInboxButton } from "./inbound-actions";

export const dynamic = "force-dynamic";

const VIEWS: Array<{ value: InboundView; label: string }> = [
  { value: "UNMATCHED", label: "Chưa phân loại" },
  { value: "PROCESSING", label: "Đang xử lý" },
  { value: "COMPLETED", label: "Hoàn tất" },
  { value: "FAILED", label: "Thất bại" },
];

const STATUS: Record<
  string,
  { label: string; variant: BadgeVariant }
> = {
  UNMATCHED: { label: "Chưa phân loại", variant: "warning" },
  QUEUED: { label: "Đang chờ", variant: "info" },
  PROCESSING: { label: "Đang xử lý", variant: "info" },
  COMPLETED: { label: "Hoàn tất", variant: "success" },
  FAILED: { label: "Thất bại", variant: "danger" },
};

function bytes(size: number) {
  if (size < 1024) return `${size} B`;
  return `${(size / 1024).toFixed(size < 1024 * 100 ? 1 : 0)} KB`;
}

export default async function InboundApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const parsed = InboundViewSchema.safeParse(params.view ?? "UNMATCHED");
  const view: InboundView = parsed.success ? parsed.data : "UNMATCHED";
  const [items, jobs] = await Promise.all([
    listInboundEmails(user, view),
    listJobs(user, { status: "OPEN" }),
  ]);
  const jobOptions = jobs.map((job) => ({ id: job.id, title: job.title }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-primary">Hộp thư CV</p>
          <h1 className="text-2xl font-bold tracking-normal">Hồ sơ từ Gmail</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Đồng bộ tệp CV, phân loại vị trí và theo dõi quá trình tạo hồ sơ ứng viên.
          </p>
        </div>
        <SyncInboxButton />
      </div>

      <nav className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1" aria-label="Lọc hộp thư CV">
        {VIEWS.map((item) => (
          <Link
            key={item.value}
            href={`/applications/inbound?view=${item.value}`}
            className={cn(
              "min-h-10 shrink-0 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              view === item.value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            aria-current={view === item.value ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Không có thư trong nhóm này"
          description="Đồng bộ Gmail hoặc chọn một bộ lọc khác."
        />
      ) : (
        <Table containerClassName="shadow-[0_1px_2px_rgba(24,35,33,0.04)]">
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-64">Email</TableHead>
              <TableHead className="min-w-56">Tệp đính kèm</TableHead>
              <TableHead className="min-w-44">Phân loại</TableHead>
              <TableHead className="min-w-64">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const state = STATUS[item.processingStatus];
              return (
                <TableRow key={item.id}>
                  <TableCell className="align-top">
                    <p className="font-medium">{item.sender}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                      {item.subject ?? "(Không có tiêu đề)"}
                    </p>
                    <time className="mt-1 block text-xs text-muted-foreground" dateTime={item.receivedAt.toISOString()}>
                      {item.receivedAt.toLocaleString("vi-VN")}
                    </time>
                  </TableCell>
                  <TableCell className="align-top">
                    <ul className="space-y-1.5">
                      {item.attachments.map((attachment) => (
                        <li key={attachment.id} className="text-sm">
                          <span className="font-medium">{attachment.fileName}</span>
                          <span className="ml-1 text-xs text-muted-foreground">
                            · {bytes(attachment.fileSize)} · {attachment.status === "IGNORED" ? "Bỏ qua" : attachment.status === "FAILED" ? "Lỗi" : attachment.status === "PROCESSED" ? "Đã tạo hồ sơ" : "Hợp lệ"}
                          </span>
                          {attachment.reason && (
                            <p className="text-xs text-destructive">{attachment.reason}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                  <TableCell className="align-top">
                    <Badge variant={state.variant}>{state.label}</Badge>
                    <p className="mt-2 text-sm">
                      {item.matchedJob?.title ??
                        (item.matchStatus === "AMBIGUOUS" ? "Có nhiều vị trí phù hợp" : "Chưa có vị trí")}
                    </p>
                    {item.errorMessage && (
                      <p className="mt-1 text-xs text-destructive">{item.errorMessage}</p>
                    )}
                  </TableCell>
                  <TableCell className="align-top">
                    {item.processingStatus === "COMPLETED" ? (
                      <div className="space-y-1">
                        {item.attachments
                          .filter((attachment) => attachment.applicationId)
                          .map((attachment) => (
                            <Link
                              key={attachment.id}
                              href={`/applications/${attachment.applicationId}`}
                              className="block text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              Mở hồ sơ · {attachment.fileName}
                            </Link>
                          ))}
                      </div>
                    ) : item.processingStatus === "PROCESSING" || item.processingStatus === "QUEUED" ? (
                      <p className="text-sm text-muted-foreground">Hệ thống đang xử lý.</p>
                    ) : (
                      <AssignInboundForm
                        inboundEmailId={item.id}
                        jobs={jobOptions}
                        initialJobId={item.matchedJobId ?? undefined}
                        retry={item.processingStatus === "FAILED"}
                      />
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
