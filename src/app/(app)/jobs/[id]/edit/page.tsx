import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getJobForUser } from "@/services/job.service";
import { JobForm } from "../../new/job-form";
import { ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

// Sua tin tuyen dung: dung lai JobForm o che do edit (PATCH /api/jobs/:id).
// Luu y: doi noi dung JD lam signature thay doi -> AI tu dong cham lai ho so cu.
export default async function EditJobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const job = await getJobForUser(id, user);
  if (!job) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link
        href={`/jobs/${job.id}`}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Quay lại tin tuyển dụng
      </Link>
      <p className="text-xs font-semibold uppercase text-primary">Tuyển dụng</p>
      <h1 className="text-2xl font-bold">Sửa: {job.title}</h1>
      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        💡 Lưu nội dung JD sẽ làm AI tự động đánh giá lại các hồ sơ hiện có của tin này.
      </p>
      <JobForm
        mode="edit"
        initial={{
          id: job.id,
          title: job.title,
          department: job.department,
          level: job.level,
          minYearsExperience: job.minYearsExperience,
          description: job.description,
          responsibilities: job.responsibilities,
          requirements: job.requirements,
          benefits: job.benefits,
          location: job.location,
          workType: job.workType,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          applicationDeadline: job.applicationDeadline?.toISOString() ?? null,
          requiredSkills: job.requiredSkills,
          niceToHaveSkills: job.niceToHaveSkills,
        }}
      />
    </div>
  );
}
