import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function Pagination({
  page,
  totalPages,
  buildHref,
}: {
  page: number;
  totalPages: number;
  buildHref: (p: number) => string;
}) {
  if (totalPages <= 1) return null;

  const linkCls =
    "inline-flex h-11 items-center gap-1 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:h-9";
  const disabledCls =
    "inline-flex h-11 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium text-muted-foreground/60 sm:h-9";

  return (
    <div className="flex items-center justify-between border-t border-border px-4 py-3">
      <p className="text-sm text-muted-foreground">
        Trang {page} / {totalPages}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={buildHref(page - 1)} className={linkCls}>
            <ChevronLeft className="size-3.5" /> Trước
          </Link>
        ) : (
          <span className={disabledCls}>
            <ChevronLeft className="size-3.5" /> Trước
          </span>
        )}
        {page < totalPages ? (
          <Link href={buildHref(page + 1)} className={linkCls}>
            Sau <ChevronRight className="size-3.5" />
          </Link>
        ) : (
          <span className={cn(disabledCls, "opacity-0")}>
            Sau <ChevronRight className="size-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}
