import { FileQuestion } from "lucide-react";
import { LinkButton } from "@/components/ui/link-button";

export default function AppNotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <FileQuestion className="size-10 text-muted-foreground" />
      <h2 className="text-lg font-semibold">Không tìm thấy</h2>
      <p className="text-sm text-muted-foreground">
        Nội dung không tồn tại hoặc bạn không có quyền truy cập.
      </p>
      <LinkButton href="/dashboard" size="sm">
        Về Dashboard
      </LinkButton>
    </div>
  );
}
