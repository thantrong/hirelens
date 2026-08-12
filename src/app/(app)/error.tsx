"use client";

import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function AppError({
  error,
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
        {error.message || "Có lỗi không xác định, vui lòng thử lại."}
      </p>
      <Button variant="outline" size="sm" onClick={reset}>
        Thử lại
      </Button>
    </div>
  );
}
