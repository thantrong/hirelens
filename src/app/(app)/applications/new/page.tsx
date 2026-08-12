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
          Nhập thông tin ứng viên và chọn file CV (PDF, DOC, DOCX — tối đa 10MB)
        </p>
      </div>
      <UploadForm jobs={jobs.map((j) => ({ id: j.id, title: j.title }))} initialJobId={sp.jobId} />
    </div>
  );
}
