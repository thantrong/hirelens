// Helpers tao du lieu test truc tiep qua Prisma (khong di qua service de kiem
// soat trang thai chinh xac).
import { prisma } from "@/lib/prisma";
import { hash } from "bcryptjs";
import type { AuthContext } from "@/services/job.service";
import { invalidateSystemSettingsCache } from "@/services/system-settings.service";
import { resetOutboundProviderCacheForTests } from "@/infrastructure/outbound";

export async function createUser(email: string, role: "ADMIN" | "RECRUITER") {
  const passwordHash = await hash("password123", 10);
  const u = await prisma.user.create({
    data: { name: email.split("@")[0], email, passwordHash, role },
  });
  return u;
}

export function authCtx(user: { id: string; role: string }): AuthContext {
  return { id: user.id, role: user.role };
}

export async function createJob(ownerId: string, title = "Engineer") {
  return prisma.job.create({
    data: {
      title,
      department: "Engineering",
      level: "MIDDLE",
      status: "OPEN",
      minYearsExperience: 2,
      createdById: ownerId,
    },
  });
}

export async function createCandidate(email?: string) {
  return prisma.candidate.create({
    data: {
      fullName: "Ung Vien",
      email: email ?? null,
      phone: "0900000000",
      location: "HCM",
    },
  });
}

export async function createApplication(jobId: string, candidateId: string, status: string) {
  return prisma.application.create({
    data: { jobId, candidateId, source: "test", status: status as never },
  });
}

// Buffer CV hop le theo magic bytes (PDF). MIME phai khop voi buffer.
export function validPdfResume(name = "cv.pdf", type = "application/pdf") {
  return {
    name,
    type,
    size: 100,
    buffer: Buffer.from("%PDF-1.4\n% fake pdf content"),
  };
}

export async function createAiEvaluation(applicationId: string, score = 80, recommendation = "STRONG_FIT") {
  return prisma.aiEvaluation.create({
    data: {
      applicationId,
      model: "test-model",
      status: "SUCCESS",
      isCurrent: true,
      schemaVersion: "test-v1",
      score,
      recommendation: recommendation as never,
      summary: "test",
      matchedSkills: [],
      missingSkills: [],
      strengths: [],
      weaknesses: [],
      interviewQuestions: [],
      reasoning: "test",
    },
  });
}

export async function resetDb() {
  await prisma.queueJob.deleteMany();
  await prisma.outboundEmail.deleteMany();
  await prisma.recruiterEmailTemplate.deleteMany();
  await prisma.recruiterEmailSettings.deleteMany();
  await prisma.emailTemplate.deleteMany();
  await prisma.emailAttachment.deleteMany();
  await prisma.inboundEmail.deleteMany();
  await prisma.hrDecision.deleteMany();
  await prisma.recruiterNote.deleteMany();
  await prisma.aiEvaluation.deleteMany();
  await prisma.resumeFile.deleteMany();
  await prisma.application.deleteMany();
  await prisma.candidate.deleteMany();
  await prisma.job.deleteMany();
  await prisma.systemSetting.deleteMany();
  await prisma.user.deleteMany();
  // Invalidate in-memory caches so DB-first resolution sees the clean state.
  invalidateSystemSettingsCache();
  resetOutboundProviderCacheForTests();
}
