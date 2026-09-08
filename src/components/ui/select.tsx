import * as React from "react";
import { cn } from "@/lib/cn";

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-11 w-full cursor-pointer rounded-md border border-border bg-card px-3 py-2 text-sm shadow-[0_1px_1px_rgba(24,35,33,0.02)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50 sm:h-10",
        className,
      )}
      {...props}
    />
  );
}
