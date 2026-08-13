import { prisma } from "@/lib/prisma";
import { z } from "zod";
import type { AuthContext } from "@/services/job.service";

export interface CandidateInput {
  fullName: string;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
}

// Dedup Candidate theo email (ADR-006): neu co email -> reuse, khong co -> tao moi.
export async function findOrCreateCandidate(input: CandidateInput) {
  if (input.email) {
    const existing = await prisma.candidate.findUnique({ where: { email: input.email } });
    if (existing) {
      return existing;
    }
  }
  return prisma.candidate.create({
    data: {
      fullName: input.fullName,
      email: input.email ?? null,
      phone: input.phone ?? null,
      location: input.location ?? null,
      linkedinUrl: input.linkedinUrl ?? null,
      githubUrl: input.githubUrl ?? null,
      portfolioUrl: input.portfolioUrl ?? null,
    },
  });
}

// ============================================================
// P1.3: HR sua/xac nhan thong tin Candidate tren detail page.
// ============================================================
export const UpdateCandidateInputSchema = z.object({
  fullName: z.string().trim().min(1, "Họ và tên không được bỏ trống.").max(120),
  email: z.email("Email không hợp lệ.").max(200).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  location: z.string().trim().max(200).optional().nullable(),
  linkedinUrl: z.url("LinkedIn URL không hợp lệ.").max(300).optional().nullable(),
  githubUrl: z.url("GitHub URL không hợp lệ.").max(300).optional().nullable(),
  portfolioUrl: z.url("Portfolio URL không hợp lệ.").max(300).optional().nullable(),
});
export type UpdateCandidateInput = z.infer<typeof UpdateCandidateInputSchema>;

// Cap nhat Candidate cua mot Application (RBAC single-tenant).
// Email unique: neu email moi thuoc candidate khac -> CANDIDATE_EMAIL_CONFLICT
// (khong merge ngam, khong 500 - P1.3).
export async function updateCandidateForApplication(
  appId: string,
  user: AuthContext,
  input: UpdateCandidateInput,
) {
  const app = await prisma.application.findUnique({
    where: { id: appId },
    select: { candidateId: true, job: { select: { createdById: true } } },
  });
  if (!app) throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  if (user.role !== "ADMIN" && app.job.createdById !== user.id) {
    throw new Error("APP_NOT_FOUND_OR_FORBIDDEN");
  }

  const norm = (s?: string | null) => (s == null ? null : s.trim() || null);
  const email = norm(input.email);

  if (email) {
    const owner = await prisma.candidate.findUnique({
      where: { email },
      select: { id: true },
    });
    if (owner && owner.id !== app.candidateId) {
      throw new Error("CANDIDATE_EMAIL_CONFLICT");
    }
  }

  return prisma.candidate.update({
    where: { id: app.candidateId },
    data: {
      fullName: input.fullName.trim() || "Unknown Candidate",
      email,
      phone: norm(input.phone),
      location: norm(input.location),
      linkedinUrl: norm(input.linkedinUrl),
      githubUrl: norm(input.githubUrl),
      portfolioUrl: norm(input.portfolioUrl),
    },
  });
}
