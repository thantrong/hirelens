import { requireUser } from "@/lib/session";
import {
  listAllOutboundEmailsForUser,
  OutboundEmailListQuerySchema,
} from "@/services/outbound-email.service";
import { EmailsClient, type EmailRow } from "./emails-client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thư đã gửi" };

export default async function EmailsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const parsed = OutboundEmailListQuerySchema.safeParse({
    status: typeof sp.status === "string" ? sp.status : undefined,
    q: typeof sp.q === "string" ? sp.q : undefined,
    page: typeof sp.page === "string" ? sp.page : undefined,
  });
  const query = parsed.success ? parsed.data : { page: 1 };
  const { items, total, page, pageSize } = await listAllOutboundEmailsForUser(
    user,
    query,
  );

  const rows: EmailRow[] = items.map((e) => ({
    id: e.id,
    applicationId: e.applicationId,
    recipient: e.recipient,
    sender: e.sender,
    subject: e.subject,
    body: e.body,
    status: e.status,
    attempts: e.attempts,
    lastError: e.lastError,
    sentAt: e.sentAt,
    failedAt: e.failedAt,
    createdAt: e.createdAt,
    candidateName: e.candidateName,
    jobTitle: e.jobTitle,
  }));

  const statusFilter = "status" in query ? String(query.status ?? "") : "";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Thư đã gửi</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Lịch sử email hệ thống gửi cho ứng viên — bấm “Xem” để đọc nội dung đầy đủ
          </p>
        </div>
      </div>
      <EmailsClient
        items={rows}
        total={total}
        page={page}
        pageSize={pageSize}
        status={statusFilter}
        q={"q" in query ? String(query.q ?? "") : ""}
      />
    </div>
  );
}
