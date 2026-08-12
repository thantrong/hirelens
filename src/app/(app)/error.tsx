"use client";

import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

// P1.3: Khong bao gio render error.message (co the chua Prisma query, user id,
// duong dan file noi bo). Chi hien thi thong diep chung; chi tiet o server logs.
export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <AlertTriangle className="size-10 text-destructive" />
      <h2 className="text-lg font-semibold">Đã có lỗi xảy ra</h2>
      <p className="text-sm text-muted-foreground">
        Có lỗi không xác định, vui lòng thử lại. Nếu lỗi vẫn tiếp tục, hãy liên
        hệ quản trị viên.
      </p>
      <Button variant="outline" size="sm" onClick={reset}>
        Thử lại
      </Button>
    </div>
  );
}
