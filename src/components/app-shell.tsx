import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { NavLinks } from "@/components/nav-links";
import { logoutAction } from "@/actions/auth";
import { Badge } from "@/components/ui/badge";
import { LogOut, ScanSearch } from "lucide-react";

export async function AppShell({ children }: { children: ReactNode }) {
  const session = await auth();
  const user = session?.user;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 shadow-[0_1px_0_rgba(24,35,33,0.02)] backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 sm:flex-nowrap sm:px-6 sm:py-0 lg:px-8">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5 font-semibold tracking-normal">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
              <ScanSearch className="size-4.5" />
            </span>
            <span className="text-base">HireLens</span>
          </Link>
          <div className="order-last w-full sm:order-none sm:w-auto">
            <NavLinks />
          </div>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {user?.name && <span className="hidden text-sm text-muted-foreground lg:inline">{user.name}</span>}
            <Badge className="hidden sm:inline-flex" variant={user?.role === "ADMIN" ? "default" : "secondary"}>
              {user?.role === "ADMIN" ? "Admin" : "Recruiter"}
            </Badge>
            <form action={logoutAction}>
              <button
                type="submit"
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:w-auto sm:gap-1.5 sm:px-2"
                aria-label="Đăng xuất"
                title="Đăng xuất"
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
    </div>
  );
}
