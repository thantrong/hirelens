import { auth } from "@/auth";
import { redirect } from "next/navigation";
import type { AuthContext } from "@/services/job.service";

// Bao ve server pages: chua dang nhap -> redirect /login.
export async function requireUser(): Promise<AuthContext> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  return { id: session.user.id, role: session.user.role };
}

// Dung trong API route handlers: tra null neu chua auth -> tra 401.
export function getAuthContext(
  session: { user?: { id?: string; role?: string } } | null,
): AuthContext | null {
  if (!session?.user?.id) return null;
  return { id: session.user.id, role: session.user.role ?? "RECRUITER" };
}
