import { JobForm } from "./job-form";

export const metadata = { title: "Tạo tin tuyển dụng" };

export default function NewJobPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tạo tin tuyển dụng</h1>
        <p className="text-sm text-muted-foreground">
          Nhập thông tin vị trí tuyển dụng mới
        </p>
      </div>
      <JobForm />
    </div>
  );
}
