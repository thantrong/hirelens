"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { BriefcaseBusiness, Inbox, LayoutDashboard, Mail, Settings, Users } from "lucide-react";

const LINKS = [
  { href: "/dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/jobs", label: "Tin tuyển dụng", shortLabel: "Tin tuyển", icon: BriefcaseBusiness },
  { href: "/applications", label: "Ứng viên", icon: Users },
  { href: "/applications/inbound", label: "Hộp thư CV", shortLabel: "Hộp thư", icon: Inbox },
  { href: "/emails", label: "Thư đã gửi", shortLabel: "Thư", icon: Mail },
  { href: "/settings", label: "Cấu hình", icon: Settings },
];

export function NavLinks() {
  const pathname = usePathname();
  const activeHref = LINKS
    .filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav className="grid w-full grid-cols-6 gap-1 sm:flex sm:w-auto sm:items-center">
      {LINKS.map((l) => {
        const active = activeHref === l.href;
        const Icon = l.icon;
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cn(
              "relative inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1 text-center text-xs font-medium transition-colors sm:min-h-9 sm:px-3 sm:text-sm",
              active
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="hidden size-4 sm:block" />
            {l.shortLabel ? (
              <>
                <span className="sm:hidden">{l.shortLabel}</span>
                <span className="hidden sm:inline">{l.label}</span>
              </>
            ) : (
              l.label
            )}
          </Link>
        );
      })}
    </nav>
  );
}
