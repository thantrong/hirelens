// Shared domain types. Phan nay se duoc dung tu Phase 4 (AI Screening).
import { z } from "zod";

export const SkillEvidenceSchema = z.object({
  skill: z.string(),
  evidence: z.string(),
});

export const MissingSkillSchema = z.object({
  skill: z.string(),
  importance: z.string().optional(),
});

export const StrengthSchema = z.object({
  title: z.string(),
  detail: z.string(),
});

export const InterviewQuestionSchema = z.object({
  question: z.string(),
  purpose: z.string().optional(),
});

// Shape AI output bat buoc phai khop voi schema nay (Zod validate truoc khi persist).
export const AiEvaluationResultSchema = z.object({
  candidateInfo: z
    .object({
      fullName: z.string(),
      email: z.string(),
      phone: z.string(),
      location: z.string(),
    })
    .optional(),
  summary: z.string(),
  score: z.number().min(0).max(100),
  recommendation: z.enum(["STRONG_FIT", "POTENTIAL_FIT", "NOT_FIT"]),
  matchedSkills: z.array(SkillEvidenceSchema),
  missingSkills: z.array(MissingSkillSchema),
  strengths: z.array(StrengthSchema),
  weaknesses: z.array(StrengthSchema),
  experienceLevel: z.string().optional(),
  reasoning: z.string(),
  interviewQuestions: z.array(InterviewQuestionSchema),
});

export type AiEvaluationResult = z.infer<typeof AiEvaluationResultSchema>;
