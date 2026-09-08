// ============================================================================
// Outbound recruitment email domain contract (Phase 5.5). Pure functions.
// - AI khong bao gio gui/draft email: chi HR authenticated action tu detail
//   page co the XAC NHAN mot email.
// - INTERVIEW_INVITATION chi khi Application.status = INTERVIEW;
//   REJECTION_THANK_YOU chi khi status = REJECTED.
// - Preview/render deterministic; confirm ghi snapshot + durable job atomically.
// ============================================================================
import { z } from "zod";
import {
  EmailTemplateTypeSchema,
  type EmailTemplateType,
  type ApplicationStatus,
} from "@/domain/enums";

export { EmailTemplateTypeSchema, type EmailTemplateType };
export { OutboundEmailStatusSchema, type OutboundEmailStatus } from "@/domain/enums";

// Input cho preview + confirm. `confirmed: true` bat buoc o confirm (explicit
// confirmation request); preview KHONG dua vao confirm va khong persist.
export const SendOutboundEmailInputSchema = z.object({
  type: EmailTemplateTypeSchema,
  confirmed: z.literal(true).optional(),
});
export type SendOutboundEmailInput = z.infer<typeof SendOutboundEmailInputSchema>;

// Template type chi duoc gui khi Application dang o dung HR-controlled status.
export const TEMPLATE_TYPE_TO_STATUS: Record<
  EmailTemplateType,
  Extract<ApplicationStatus, "INTERVIEW" | "REJECTED">
> = {
  INTERVIEW_INVITATION: "INTERVIEW",
  REJECTION_THANK_YOU: "REJECTED",
};

export const EMAIL_TEMPLATE_TYPE_LABELS: Record<EmailTemplateType, string> = {
  INTERVIEW_INVITATION: "Thư mời phỏng vấn",
  REJECTION_THANK_YOU: "Thư cảm ơn & thông báo kết quả",
};

// ---------------------------------------------------------------------------
// Default templates (deterministic seed by code, vi du migration seed khong
// phu hop). Placeholders duoc render ben duoi; khong bao gio chen HTML.
// ---------------------------------------------------------------------------
export interface EmailTemplateDef {
  name: string;
  version: number;
  subjectTemplate: string;
  bodyTemplate: string;
}

export const DEFAULT_EMAIL_TEMPLATES: Record<EmailTemplateType, EmailTemplateDef> = {
  INTERVIEW_INVITATION: {
    name: "Thư mời phỏng vấn",
    version: 1,
    subjectTemplate:
      "[{{company_name}}] Thư mời phỏng vấn – {{job_title}}",
    bodyTemplate: [
      "Kính gửi {{candidate_name}},",
      "",
      "Cảm ơn bạn đã quan tâm và ứng tuyển vị trí {{job_title}} tại {{company_name}}.",
      "",
      "Sau khi xem xét hồ sơ của bạn, chúng tôi rất vui được mời bạn tham dự một buổi phỏng vấn. Bộ phận tuyển dụng sẽ liên hệ với bạn qua email ({{candidate_email}}) để sắp xếp thời gian cụ thể.",
      "",
      "Trân trọng,",
      "{{company_name}}",
    ].join("\n"),
  },
  REJECTION_THANK_YOU: {
    name: "Thư cảm ơn & thông báo kết quả",
    version: 1,
    subjectTemplate:
      "[{{company_name}}] Cảm ơn bạn đã ứng tuyển – {{job_title}}",
    bodyTemplate: [
      "Kính gửi {{candidate_name}},",
      "",
      "Cảm ơn bạn đã dành thời gian ứng tuyển vị trí {{job_title}} tại {{company_name}}.",
      "",
      "Sau khi xem xét kỹ lưỡng, chúng tôi rất tiếc phải thông báo rằng hồ sơ của bạn hiện chưa phù hợp với yêu cầu của vị trí. Hồ sơ của bạn sẽ được lưu lại để cân nhắc cho các cơ hội phù hợp hơn trong tương lai.",
      "",
      "Chúc bạn sớm tìm được cơ hội phù hợp.",
      "",
      "Trân trọng,",
      "{{company_name}}",
    ].join("\n"),
  },
};

export interface EmailRenderVars {
  candidateName: string;
  candidateEmail?: string | null;
  jobTitle: string;
  companyName: string;
}

// Deterministic render: thay placeholder cua template. Khong escape HTML (email
// text/plain). Ma nguon + app data co dinh -> cung input, cung output.
export function renderEmailTemplate(
  template: Pick<EmailTemplateDef, "subjectTemplate" | "bodyTemplate">,
  vars: EmailRenderVars,
): { subject: string; body: string } {
  const company = vars.companyName || "Công ty";
  const replace = (value: string) =>
    value
      .replaceAll("{{candidate_name}}", vars.candidateName)
      .replaceAll("{{candidate_email}}", vars.candidateEmail ?? "")
      .replaceAll("{{job_title}}", vars.jobTitle)
      .replaceAll("{{company_name}}", company);
  return {
    subject: replace(template.subjectTemplate).trim(),
    body: replace(template.bodyTemplate).trim(),
  };
}