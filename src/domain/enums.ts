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

// Phase 6 - JD chi tiet: hinh thuc lam viec (theo mau JD itviec: At office...).
export const WorkTypeSchema = z.enum(["AT_OFFICE", "HYBRID", "REMOTE"]);
export type WorkType = z.infer<typeof WorkTypeSchema>;

export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  AT_OFFICE: "Tại văn phòng",
  HYBRID: "Linh hoạt (Hybrid)",
  REMOTE: "Remote",
};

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

export const QueueJobTypeSchema = z.enum([
  "PARSE_RESUME",
  "EVALUATE_APPLICATION",
  "PROCESS_INBOUND_EMAIL",
  "SEND_OUTBOUND_EMAIL",
]);
export type QueueJobType = z.infer<typeof QueueJobTypeSchema>;

// Trang thai job queue, KHONG phai Application pipeline status.
export const QueueJobStatusSchema = z.enum([
  "PENDING", // cho claim
  "RUNNING", // da claim (locked)
  "SUCCEEDED", // hoan tat
  "FAILED", // that bai vinh vien (sau maxAttempts)
]);
export type QueueJobStatus = z.infer<typeof QueueJobStatusSchema>;

export const InboundEmailProviderSchema = z.enum(["GMAIL"]);
export const InboundMatchStatusSchema = z.enum(["UNMATCHED", "MATCHED", "AMBIGUOUS"]);
export const InboundProcessingStatusSchema = z.enum([
  "UNMATCHED",
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
]);
export const EmailAttachmentStatusSchema = z.enum([
  "VALID",
  "IGNORED",
  "FAILED",
  "PROCESSED",
]);

export const EmailTemplateTypeSchema = z.enum([
  "INTERVIEW_INVITATION",
  "REJECTION_THANK_YOU",
]);
export type EmailTemplateType = z.infer<typeof EmailTemplateTypeSchema>;

// OutboundEmail.status la delivery/audit state, KHONG phai pipeline status.
export const OutboundEmailStatusSchema = z.enum([
  "QUEUED",
  "SENDING",
  "SENT",
  "FAILED",
]);
export type OutboundEmailStatus = z.infer<typeof OutboundEmailStatusSchema>;
