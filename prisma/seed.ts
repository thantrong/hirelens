// Seed cau hinh cho HireLens (P2.2 review fix):
// - Chi tao USERS + JOBS mau. KHONG tao candidate/application/resumeFile/AI.
// - Idempotent: chay lai khong tao trung, KHONG xoa du lieu da co (non-destructive).
// - CV that chi den tu upload cua HR (khong seed file fake tro den storage rong).
// Chay: npx prisma db seed  (hoac tu dong sau migrate dev)
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hash } from "bcryptjs";
import {
  DEFAULT_EMAIL_TEMPLATES,
  type EmailTemplateDef,
} from "../src/domain/outbound-email";
import type { EmailTemplateType } from "../src/domain/enums";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const DEMO_JOBS = [
  {
    title: "Frontend Engineer",
    department: "Engineering",
    level: "MIDDLE" as const,
    description:
      "Build modern web applications with React / Next.js / TypeScript.",
    requiredSkills: ["React", "TypeScript", "Next.js"],
    niceToHaveSkills: ["Tailwind CSS", "Testing", "PostgreSQL"],
    minYearsExperience: 3,
  },
  {
    title: "Data Analyst",
    department: "Data",
    level: "JUNIOR" as const,
    description: "Analyze business data and build dashboards with SQL.",
    requiredSkills: ["SQL", "Excel", "Python"],
    niceToHaveSkills: ["Tableau", "Power BI"],
    minYearsExperience: 1,
  },
];

async function main() {
  console.log("Seeding HireLens (users + jobs only)...");

  const passwordHash = await hash("password123", 10);

  // Users - upsert theo email (idempotent)
  const admin = await prisma.user.upsert({
    where: { email: "admin@hirelens.dev" },
    update: { role: "ADMIN" },
    create: {
      name: "Admin HireLens",
      email: "admin@hirelens.dev",
      passwordHash,
      role: "ADMIN",
    },
  });
  const recruiter = await prisma.user.upsert({
    where: { email: "recruiter@hirelens.dev" },
    update: { role: "RECRUITER" },
    create: {
      name: "Recruiter Demo",
      email: "recruiter@hirelens.dev",
      passwordHash,
      role: "RECRUITER",
    },
  });
  console.log(`Users: admin=${admin.email} recruiter=${recruiter.email}`);

  // Jobs - find-or-create theo (title, createdById) de khong tao trung khi chay lai
  for (const j of DEMO_JOBS) {
    const existing = await prisma.job.findFirst({
      where: { title: j.title, createdById: recruiter.id },
    });
    if (existing) {
      console.log(`Job exists (skip): ${j.title}`);
      continue;
    }
    const job = await prisma.job.create({
      data: {
        ...j,
        status: "OPEN",
        createdById: recruiter.id,
      },
    });
    console.log(`Job created: ${job.title}`);
  }

  // Khong seed Candidate/Application/ResumeFile - chi dung CV that tu upload.
  console.log(
    "(Khong seed app/CV - chi dung CV that tu upload cua HR; seed chi cau hinh users + jobs)",
  );

  // Phase 5.5: email templates (deterministic code seed, idempotent upsert).
  const templateDefs = Object.entries(DEFAULT_EMAIL_TEMPLATES) as Array<
    [EmailTemplateType, EmailTemplateDef]
  >;
  for (const [type, def] of templateDefs) {
    const template = await prisma.emailTemplate.upsert({
      where: { type_version: { type, version: def.version } },
      update: { name: def.name, active: true },
      create: {
        type,
        name: def.name,
        version: def.version,
        subjectTemplate: def.subjectTemplate,
        bodyTemplate: def.bodyTemplate,
        active: true,
      },
    });
    console.log(`Email template ready: ${template.type} v${template.version}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
