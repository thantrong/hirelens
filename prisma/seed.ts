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

  // Phase 3: ResumeFile co parsedText (demo) de detail page hien thi noi dung
  // da phan tich. storageKey la demo (khong co file thuc tren disk).
  await prisma.resumeFile.create({
    data: {
      applicationId: app1.id,
      fileName: "cv-nguyen-van-a.pdf",
      storageKey: "seed-demo/app1.pdf",
      fileType: "application/pdf",
      fileSize: 5120,
      parseStatus: "SUCCESS",
      parsedText:
        "Nguyen Van A\nHo Chi Minh\nEmail: a@example.com\nPhone: 0901 111 111\n\nKINH NGHIEM LAM VIEC\nFrontend Engineer - ABC Company (2021 - nay)\n- Phat trien ung dung web voi React / Next.js / TypeScript.\n- Toi uu hieu nang, tang Core Web Vitals.\n\nKY NANG\nReact, TypeScript, Next.js, Tailwind CSS, Testing, PostgreSQL",
      uploadedById: recruiter.id,
    },
  });
  await prisma.resumeFile.create({
    data: {
      applicationId: app2.id,
      fileName: "cv-tran-thi-b.pdf",
      storageKey: "seed-demo/app2.pdf",
      fileType: "application/pdf",
      fileSize: 4608,
      parseStatus: "SUCCESS",
      parsedText:
        "Tran Thi B\nHa Noi\nEmail: b@example.com\nPhone: 0902 222 222\n\nKY NANG\nSQL, Excel, Python, Tableau, Power BI\n\nKINH NGHIEM\nData Analyst - XYZ Company (2020 - nay)\n- Phan tich du lieu kinh doanh, xay dung dashboard.",
      uploadedById: recruiter.id,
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

  // P2.1: currentScore/currentRecommendation la snapshot cua AiEvaluation hien
  // tai. Seed phai tao AiEvaluation khop de giu invariant (khong co score ma
  // khong co evaluation SUCCESS/isCurrent).
  await prisma.aiEvaluation.create({
    data: {
      applicationId: app1.id,
      model: "seed-demo",
      status: "SUCCESS",
      isCurrent: true,
      schemaVersion: "v1",
      score: 82,
      recommendation: "STRONG_FIT",
      summary: "Phu hop manh voi JD (Next.js, TypeScript).",
      matchedSkills: ["Next.js", "TypeScript"],
      missingSkills: ["GraphQL"],
      strengths: ["Kinh nghiem full-stack, tao hinh truc quan tot."],
      weaknesses: [],
      interviewQuestions: ["Hay giai thich cach toi uu React Server Components."],
      reasoning: "Seed demo - du lieu mau cho Phase 4.",
    },
  });
  await prisma.aiEvaluation.create({
    data: {
      applicationId: app2.id,
      model: "seed-demo",
      status: "SUCCESS",
      isCurrent: true,
      schemaVersion: "v1",
      score: 74,
      recommendation: "POTENTIAL_FIT",
      summary: "Co tien nang, thieu mot vai ky nang then chot.",
      matchedSkills: ["React"],
      missingSkills: ["Next.js", "TypeScript"],
      strengths: ["Tu duy san pham tot."],
      weaknesses: [],
      interviewQuestions: ["Ban da lam viec voi SSR nhu the nao?"],
      reasoning: "Seed demo - du lieu mau cho Phase 4.",
    },
  });

  // P2.1 assertion: khong duoc ton tai Application co score ma khong co
  // AiEvaluation SUCCESS + isCurrent tuong ung.
  const scored = await prisma.application.findMany({
    where: { currentScore: { not: null } },
    select: { id: true },
  });
  for (const a of scored) {
    const ok = await prisma.aiEvaluation.count({
      where: { applicationId: a.id, status: "SUCCESS", isCurrent: true },
    });
    if (ok === 0) {
      throw new Error(
        `Seed integrity: application ${a.id} has currentScore but no SUCCESS/current AiEvaluation`,
      );
    }
  }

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
