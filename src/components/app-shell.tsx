import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { NavLinks } from "@/components/nav-links";
import { logoutAction } from "@/actions/auth";
import { Badge } from "@/components/ui/badge";
import { LogOut } from "lucide-react";

export async function AppShell({ children }: { children: ReactNode }) {
  const session = await auth();
  const user = session?.user;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground">
              H
            </span>
            HireLens
          </Link>
          <NavLinks />
          <div className="ml-auto flex items-center gap-3">
            {user?.name && <span className="text-sm text-muted-foreground">{user.name}</span>}
            <Badge variant={user?.role === "ADMIN" ? "default" : "secondary"}>
              {user?.role === "ADMIN" ? "Admin" : "Recruiter"}
            </Badge>
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <LogOut className="size-4" />
                Đăng xuất
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
