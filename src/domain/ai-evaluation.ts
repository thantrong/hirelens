// ============================================================================
// Phase 4 AI Screening - domain (pure, khong I/O, khong DB).
// Source: .docs/PHASE_4_GEMINI_DESIGN.md (provider/runtime decisions) and
// .docs/PHASE_4_DEEPSEEK_DESIGN.md (provider-independent domain contract).
// Zod schemas + rubric + score/recommendation pure functions.
// Service bat buoc Zod parse + verify evidence truoc khi coi response la domain
// result. Model KHONG duoc quyet dinh weight/total/recommendation.
// ============================================================================
import { z } from "zod";

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------
export const EvidenceRefSchema = z.object({
  sourceIds: z
    .array(z.string().min(1))
    .min(1)
    .describe("Evidence unit IDs in document order."),
  excerpt: z
    .string()
    .min(1)
    .max(2000)
    .describe(
      "Verbatim text copied from the cited evidence units, at most 2000 characters. Never paraphrase. Prefer one source ID. For multiple non-contiguous exact snippets, join snippets with literal ... in the same order as their source IDs.",
    ),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

// Chuan hoa text de so khop excerpt voi source (Unicode + whitespace).
export function normalizeEvidenceText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .replace(/\s*([,.;:!?])\s*/g, "$1")
    .trim()
    .toLowerCase();
}

// ---------------------------------------------------------------------------
// Phase 4A - resume understanding
// ---------------------------------------------------------------------------
export const CandidatePatchFieldSchema = z.enum([
  "email",
  "phone",
  "location",
  "linkedinUrl",
  "githubUrl",
  "portfolioUrl",
]);
export type CandidatePatchField = z.infer<typeof CandidatePatchFieldSchema>;

export const CandidatePatchSchema = z.object({
  field: CandidatePatchFieldSchema,
  value: z.string().min(1).max(500),
  confidence: z.number().min(0).max(1),
  evidence: z.array(EvidenceRefSchema).min(1),
});
export type CandidatePatch = z.infer<typeof CandidatePatchSchema>;

export const ResumeUnderstandingSchema = z.object({
  candidatePatches: z.array(CandidatePatchSchema),
  headline: z.string().max(300).nullable(),
  skills: z.array(
    z.object({
      name: z.string().min(1).max(100),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  education: z.array(
    z.object({
      institution: z.string().max(300).nullable(),
      field: z.string().max(200).nullable(),
      period: z.string().max(100).nullable(),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  experience: z.array(
    z.object({
      company: z.string().max(300).nullable(),
      role: z.string().max(200).nullable(),
      period: z.string().max(100).nullable(),
      highlights: z.array(z.string().max(500)),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  projects: z.array(
    z.object({
      name: z.string().max(300).nullable(),
      description: z.string().max(1000).nullable(),
      technologies: z.array(z.string().max(100)),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  languages: z.array(
    z.object({
      name: z.string().min(1).max(100),
      level: z.string().max(100).nullable(),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  warnings: z.array(z.string().max(300)),
});
export type ResumeUnderstanding = z.infer<typeof ResumeUnderstandingSchema>;

// ---------------------------------------------------------------------------
// Phase 4B - JD matching (model cham criterion, service tinh total)
// ---------------------------------------------------------------------------
export const CriterionKeySchema = z.enum([
  "requiredSkills",
  "experience",
  "projects",
  "education",
  "niceToHave",
  "evidenceQuality",
]);
export type CriterionKey = z.infer<typeof CriterionKeySchema>;

export const ModelEvaluationSchema = z.object({
  summary: z.string().min(1).max(2000),
  criteria: z.array(
    z.object({
      key: CriterionKeySchema,
      score: z.number().min(0).max(100),
      explanation: z.string().min(1).max(1000),
      evidence: z.array(EvidenceRefSchema),
    }),
  ),
  matchedRequirements: z.array(
    z.object({
      requirement: z.string().min(1).max(500),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  missingRequirements: z.array(
    z.object({
      requirement: z.string().min(1).max(500),
      importance: z.enum(["REQUIRED", "NICE_TO_HAVE"]),
    }),
  ),
  strengths: z.array(
    z.object({
      title: z.string().min(1).max(200),
      detail: z.string().min(1).max(1000),
      evidence: z.array(EvidenceRefSchema).min(1),
    }),
  ),
  concerns: z.array(
    z.object({
      title: z.string().min(1).max(200),
      detail: z.string().min(1).max(1000),
      evidence: z.array(EvidenceRefSchema),
    }),
  ),
  interviewQuestions: z
    .array(
      z.object({
        question: z.string().min(1).max(500),
        purpose: z.string().min(1).max(500),
      }),
    )
    .max(10),
  warnings: z.array(z.string().max(300)),
});
export type ModelEvaluation = z.infer<typeof ModelEvaluationSchema>;

// ---------------------------------------------------------------------------
// Rubric - service so huu weight/total/recommendation (screening-rubric-v1)
// ---------------------------------------------------------------------------
export const SCREENING_RUBRIC = {
  requiredSkills: 35,
  experience: 25,
  projects: 15,
  education: 10,
  niceToHave: 10,
  evidenceQuality: 5,
} as const;
export type CriterionKeyOfRubric = keyof typeof SCREENING_RUBRIC;
export const RUBRIC_VERSION = "screening-rubric-v1";

// total = round(sum(criterionScore * weight) / 100)
export function computeTotalScore(
  criteria: Array<{ key: string; score: number }>,
): number {
  let sum = 0;
  for (const c of criteria) {
    const weight = (SCREENING_RUBRIC as Record<string, number>)[c.key];
    if (weight === undefined) continue; // unknown key -> bo qua (zod da chan)
    sum += c.score * weight;
  }
  return Math.round(sum / 100);
}

export function computeRecommendation(
  total: number,
): "STRONG_FIT" | "POTENTIAL_FIT" | "NOT_FIT" {
  if (total >= 80) return "STRONG_FIT";
  if (total >= 60) return "POTENTIAL_FIT";
  return "NOT_FIT";
}

// Moi criterion key phai xuat hien DUNG MOT lan. Tra ve danh sach loi
// (DUPLICATE_CRITERION:<key> / MISSING_CRITERION:<key>); rong = hop le.
export function validateCriteriaKeys(
  criteria: Array<{ key: string }>,
): string[] {
  const seen = new Set<string>();
  const errors: string[] = [];
  for (const c of criteria) {
    if (seen.has(c.key)) errors.push(`DUPLICATE_CRITERION:${c.key}`);
    seen.add(c.key);
  }
  for (const key of Object.keys(SCREENING_RUBRIC)) {
    if (!seen.has(key)) errors.push(`MISSING_CRITERION:${key}`);
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Candidate patch policy (pure) - status quyet dinh o service transaction
// ---------------------------------------------------------------------------
export const CandidatePatchStatusSchema = z.enum([
  "APPLIED",
  "NEEDS_REVIEW",
  "REJECTED_BY_HR",
  "REJECTED_INVALID",
  "REJECTED_STALE",
  "REJECTED_CONFLICT",
]);
export type CandidatePatchStatus = z.infer<typeof CandidatePatchStatusSchema>;

export const CandidatePatchDecisionSchema = CandidatePatchSchema.extend({
  status: CandidatePatchStatusSchema,
});
export type CandidatePatchDecision = z.infer<
  typeof CandidatePatchDecisionSchema
>;

// Validator deterministic theo loai field (dung cho candidate patch tu AI).
// Khong dung regex cua Phase 3 (private); giu o day de pure + test duoc.
export function validateCandidateFieldValue(
  field: CandidatePatchField,
  value: string,
): boolean {
  const v = value.trim();
  if (!v || v.length > 500) return false;
  switch (field) {
    case "email":
      return /^[\w.+-]+@[\w-]+\.[\w.-]+$/i.test(v);
    case "phone":
      return (
        /(?:\+?84|0)\s?(?:3|5|7|8|9)(?:[\s.-]?\d){8}/.test(v) &&
        /\d{7,}/.test(v)
      );
    case "location":
      return v.length >= 3;
    case "linkedinUrl":
      return /^https?:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+/i.test(v);
    case "githubUrl":
      return /^https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9_-]+/i.test(v);
    case "portfolioUrl":
      return /^https?:\/\/[^\s"'<>]+$/i.test(v);
  }
}

// ---------------------------------------------------------------------------
// Phase 3 output contract (ResumeParseArtifact) - input cua Phase 4.
// parse.service luu dung shape nay vao ResumeFile.parseArtifact (Json).
// ---------------------------------------------------------------------------
export interface ResumeParseArtifact {
  schemaVersion: string;
  parserVersion: string;
  rawText: string;
  displayText: string;
  blocks: Array<{
    id: string;
    page: number;
    text: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    regionId?: string;
  }>;
  regionOrderCandidates?: Array<{ regionIds: string[]; confidence: number }>;
  deterministicFields?: Array<{
    field: string;
    value: string;
    confidence: "HIGH" | "MEDIUM" | "LOW";
    sourceBlockIds: string[];
  }>;
  warnings: string[];
}
