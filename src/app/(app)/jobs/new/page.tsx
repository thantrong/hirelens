import { NewJobClient } from "./new-job-client";
import { JdImportDialog } from "./jd-import-dialog";

export const metadata = { title: "Tạo tin tuyển dụng" };

export default function NewJobPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tạo tin tuyển dụng</h1>
          <p className="text-sm text-muted-foreground">
            Nhập thông tin vị trí tuyển dụng mới — hoặc để AI đọc sẵn JD giúp bạn
          </p>
        </div>
        <JdImportDialog />
      </div>
      <NewJobClient />
    </div>
  );
}
