import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";

export const metadata = { title: "Đăng nhập - HireLens" };

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2 text-xl font-semibold">
          <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
            H
          </span>
          HireLens
        </div>
        <LoginForm />
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Tài khoản demo: recruiter@hirelens.dev / password123
        </p>
      </div>
    </div>
  );
}
