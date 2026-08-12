import { prisma } from "@/lib/prisma";

export interface CandidateInput {
  fullName: string;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
}

// Dedup Candidate theo email (ADR-006): neu co email -> reuse, khong co -> tao moi.
export async function findOrCreateCandidate(input: CandidateInput) {
  if (input.email) {
    const existing = await prisma.candidate.findUnique({ where: { email: input.email } });
    if (existing) {
      // cap nhat nhung truong co the bo sung sau parse
      return existing;
    }
  }
  return prisma.candidate.create({
    data: {
      fullName: input.fullName,
      email: input.email ?? null,
      phone: input.phone ?? null,
      location: input.location ?? null,
    },
  });
}
