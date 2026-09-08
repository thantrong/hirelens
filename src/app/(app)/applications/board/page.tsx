import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listBoardApplications } from "@/services/application.service";
import { ArrowLeft } from "lucide-react";
import { BoardClient } from "./board-client";

export const dynamic = "force-dynamic";

// Bảng pipeline kéo thả - thay đổi trạng thái HR trực quan.
export default async function ApplicationBoardPage() {
  const user = await requireUser();
  const cards = await listBoardApplications(user);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Tuyển dụng</p>
          <h1 className="text-2xl font-bold">Bảng pipeline</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kéo thẻ hồ sơ giữa các cột để cập nhật trạng thái. Thả về cột “Mới” không được hỗ trợ.
          </p>
        </div>
        <Link
          href="/applications"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted/60"
        >
          <ArrowLeft className="size-4" /> Xem danh sách
        </Link>
      </div>
      <BoardClient cards={cards} />
    </div>
  );
}
