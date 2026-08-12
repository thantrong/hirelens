// ADR-007: Single source of truth cho cac enum hay doi (AppStatus/Recommendation/Decision).
// Prisma enum la MVP mirror; neu doi sang string column thi CHI thay file nay + schema.
// Quy uoc: moi noi doc enum nay, chi import tu file nay - khong hard-code rai rac.
import { z } from "zod";

export const UserRoleSchema = z.enum(["ADMIN", "RECRUITER"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const JobLevelSchema = z.enum(["INTERN", "FRESHER", "JUNIOR", "MIDDLE", "SENIOR"]);
export type JobLevel = z.infer<typeof JobLevelSchema>;

export const JobStatusSchema = z.enum(["OPEN", "CLOSED"]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const ParseStatusSchema = z.enum(["PENDING", "SUCCESS", "FAILED"]);
export type ParseStatus = z.infer<typeof ParseStatusSchema>;

export const ApplicationStatusSchema = z.enum([
  "UPLOADED",
  "PARSED",
  "SCREENED",
  "SHORTLISTED",
  "INTERVIEW",
  "REJECTED",
  "HOLD",
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const FitRecommendationSchema = z.enum([
  "STRONG_FIT",
  "POTENTIAL_FIT",
  "NOT_FIT",
  "UNKNOWN",
]);
export type FitRecommendation = z.infer<typeof FitRecommendationSchema>;

export const HrDecisionTypeSchema = z.enum(["SHORTLIST", "INTERVIEW", "REJECT", "HOLD"]);
export type HrDecisionType = z.infer<typeof HrDecisionTypeSchema>;

export const AiEvaluationStatusSchema = z.enum(["PENDING", "SUCCESS", "FAILED"]);
export type AiEvaluationStatus = z.infer<typeof AiEvaluationStatusSchema>;
