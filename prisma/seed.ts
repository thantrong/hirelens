// Seed data mau cho HireLens MVP.
// Chay: npx prisma db seed  (hoac tu dong sau migrate dev)
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hash } from "bcryptjs";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Seeding HireLens...");

  // Xoa du lieu cu (thu tu con -> cha)
  await prisma.hrDecision.deleteMany();
  await prisma.recruiterNote.deleteMany();
  await prisma.aiEvaluation.deleteMany();
  await prisma.resumeFile.deleteMany();
  await prisma.application.deleteMany();
  await prisma.candidate.deleteMany();
  await prisma.job.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await hash("password123", 10);

  await prisma.user.create({
    data: {
      name: "Admin HireLens",
      email: "admin@hirelens.dev",
      passwordHash,
      role: "ADMIN",
    },
  });

  const recruiter = await prisma.user.create({
    data: {
      name: "Recruiter Demo",
      email: "recruiter@hirelens.dev",
      passwordHash,
      role: "RECRUITER",
    },
  });

  const job1 = await prisma.job.create({
    data: {
      title: "Frontend Engineer",
      department: "Engineering",
      level: "MIDDLE",
      description: "Build modern web applications with React / Next.js / TypeScript.",
      requiredSkills: ["React", "TypeScript", "Next.js"],
      niceToHaveSkills: ["Tailwind CSS", "Testing", "PostgreSQL"],
      minYearsExperience: 3,
      status: "OPEN",
      createdById: recruiter.id,
    },
  });

  const job2 = await prisma.job.create({
    data: {
      title: "Data Analyst",
      department: "Data",
      level: "JUNIOR",
      description: "Analyze business data and build dashboards with SQL.",
      requiredSkills: ["SQL", "Excel", "Python"],
      niceToHaveSkills: ["Tableau", "Power BI"],
      minYearsExperience: 1,
      status: "OPEN",
      createdById: recruiter.id,
    },
  });

  // Candidates (1 candidate khong email -> test dedup rule)
  const cand1 = await prisma.candidate.create({
    data: {
      fullName: "Nguyen Van A",
      email: "a@example.com",
      phone: "0901111111",
      location: "Ho Chi Minh",
    },
  });
  const cand2 = await prisma.candidate.create({
    data: {
      fullName: "Tran Thi B",
      email: "b@example.com",
      phone: "0902222222",
      location: "Ha Noi",
    },
  });
  const cand3 = await prisma.candidate.create({
    data: {
      fullName: "Le Van C",
      email: null,
      phone: "0903333333",
      location: "Da Nang",
    },
  });

  // Applications (Application la entity trung tam)
  const app1 = await prisma.application.create({
    data: {
      jobId: job1.id,
      candidateId: cand1.id,
      status: "PARSED",
      currentScore: 82,
      currentRecommendation: "STRONG_FIT",
      source: "manual",
    },
  });
  const app2 = await prisma.application.create({
    data: {
      jobId: job1.id,
      candidateId: cand2.id,
      status: "SHORTLISTED",
      currentScore: 74,
      currentRecommendation: "POTENTIAL_FIT",
      source: "manual",
    },
  });
  await prisma.application.create({
    data: {
      jobId: job2.id,
      candidateId: cand3.id,
      status: "UPLOADED",
      currentScore: null,
      currentRecommendation: "UNKNOWN",
      source: "manual",
    },
  });

  await prisma.recruiterNote.create({
    data: {
      applicationId: app1.id,
      authorId: recruiter.id,
      content: "Co kinh nghiem Next.js tot, nen phong van vong 1.",
    },
  });

  await prisma.hrDecision.create({
    data: {
      applicationId: app2.id,
      decision: "SHORTLIST",
      reason: "Kha phu hop, tam giu lai de so sanh them ung vien.",
      decidedById: recruiter.id,
    },
  });

  console.log("Seed done:");
  console.log("  admin@hirelens.dev / password123  (ADMIN)");
  console.log("  recruiter@hirelens.dev / password123  (RECRUITER)");
  console.log(`  Jobs: ${job1.title}, ${job2.title}`);
  console.log("  Applications: 3, Candidates: 3");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
