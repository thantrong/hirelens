import { requireUser } from "@/lib/session";
import { listJobs } from "@/services/job.service";
import { UploadForm } from "./upload-form";

export const dynamic = "force-dynamic";

export default async function NewApplicationPage({
  searchParams,
}: {
  searchParams: Promise<{ jobId?: string }>;
}) {
  const user = await requireUser();
  const sp = await searchParams;

  const jobs = await listJobs(user, { status: "OPEN" });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tải lên CV</h1>
        <p className="text-sm text-muted-foreground">
          Chọn vị trí + file CV. Thông tin ứng viên để trống để hệ thống tự
          quét từ CV (PDF, DOCX — tối đa 10MB). Đặt tên file theo quy ước{" "}
          <code className="rounded bg-muted px-1 py-0.5">
            &lt;Họ tên&gt;_&lt;Vị trí&gt;
          </code>{" "}
          (vd{" "}
          <code className="rounded bg-muted px-1 py-0.5">
            Than_Vinh_Trong_Frontend_Engineer.pdf
          </code>
          ) để nhận diện tên chính xác.
        </p>
      </div>
      <UploadForm jobs={jobs.map((j) => ({ id: j.id, title: j.title }))} initialJobId={sp.jobId} />
    </div>
  );
}
