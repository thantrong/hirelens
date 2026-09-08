// Phase 7 - Nhap nhanh JD co san: AI doc van ban JD (dan hoac tu file)
// -> tra ve draft co cau truc de dien san form tao tin. Nguyen tac:
// KHONG bia du lieu - thieu thi null + warning; draft CHI dien form, viec
// luu DB van qua POST /api/jobs thong thuong (human-in-the-loop).
import { z } from "zod";

export const ModelJdParseSchema = z.object({
  title: z.string().min(1).max(200).nullable(),
  department: z.string().max(100).nullable(),
  level: z.enum(["INTERN", "FRESHER", "JUNIOR", "MIDDLE", "SENIOR"]).nullable(),
  responsibilities: z.string().max(10000).nullable(),
  requirements: z.string().max(10000).nullable(),
  benefits: z.string().max(10000).nullable(),
  location: z.string().max(300).nullable(),
  workType: z.enum(["AT_OFFICE", "HYBRID", "REMOTE"]).nullable(),
  // Luong theo TRIEU VND/thang de dong bo voi form (null = thoa thuan).
  salaryMin: z.number().int().min(0).max(1000).nullable(),
  salaryMax: z.number().int().min(0).max(1000).nullable(),
  // Deadline dang YYYY-MM-DD cho input[type=date].
  applicationDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  requiredSkills: z.array(z.string().min(1).max(60)).max(30),
  niceToHaveSkills: z.array(z.string().min(1).max(60)).max(30),
  minYearsExperience: z.number().int().min(0).max(40).nullable(),
  warnings: z.array(z.string().max(300)).max(10),
});
export type ModelJdParse = z.infer<typeof ModelJdParseSchema>;

// Draft tra ve client de dien JobForm (tat ca truong da an toan kieu).
export interface JdDraft {
  title: string;
  department: string | null;
  level: string | null;
  description: string | null;
  responsibilities: string | null;
  requirements: string | null;
  benefits: string | null;
  location: string | null;
  workType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  applicationDeadline: string | null;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  minYearsExperience: number;
  warnings: string[];
  source: "text" | "file";
}

// Ham thuan: ModelJdParse (da validate) -> JdDraft dien form.
export function toJdDraft(
  parsed: ModelJdParse,
  source: "text" | "file",
  extraWarnings: string[] = [],
): JdDraft {
  return {
    title: parsed.title ?? "",
    department: parsed.department,
    level: parsed.level,
    description: null, // overview khong bat buoc - HR tu bo sung neu muon
    responsibilities: parsed.responsibilities,
    requirements: parsed.requirements,
    benefits: parsed.benefits,
    location: parsed.location,
    workType: parsed.workType,
    salaryMin: parsed.salaryMin,
    salaryMax: parsed.salaryMax,
    applicationDeadline: parsed.applicationDeadline,
    requiredSkills: parsed.requiredSkills,
    niceToHaveSkills: parsed.niceToHaveSkills,
    minYearsExperience: parsed.minYearsExperience ?? 0,
    warnings: [...parsed.warnings, ...extraWarnings],
    source,
  };
}
