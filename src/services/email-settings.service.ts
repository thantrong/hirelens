import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { AuthContext } from "@/services/job.service";
import {
  DEFAULT_EMAIL_TEMPLATES,
  type EmailTemplateDef,
} from "@/domain/outbound-email";
import {
  EmailTemplateTypeSchema,
  type EmailTemplateType,
} from "@/domain/enums";
import {
  resolveCompanyName,
  resolveGmailSendFrom,
} from "@/services/system-settings.service";

const emailSchema = z.string().trim().email().max(254);

export const UpdateEmailIdentitySchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  senderEmail: emailSchema,
});

const ALLOWED_PLACEHOLDERS = new Set([
  "candidate_name",
  "candidate_email",
  "job_title",
  "company_name",
]);

function hasOnlyKnownPlaceholders(value: string): boolean {
  const matches = value.matchAll(/{{\s*([^{}]+?)\s*}}/g);
  for (const match of matches) {
    if (!ALLOWED_PLACEHOLDERS.has(match[1])) return false;
  }
  return !value.replace(/{{\s*[^{}]+?\s*}}/g, "").includes("{{");
}

export const SaveEmailTemplateSchema = z.object({
  type: EmailTemplateTypeSchema,
  name: z.string().trim().min(2).max(100),
  subjectTemplate: z
    .string()
    .trim()
    .min(2)
    .max(200)
    .refine((value) => !/[\r\n]/.test(value), "Subject must be one line")
    .refine(hasOnlyKnownPlaceholders, "Unknown email placeholder"),
  bodyTemplate: z
    .string()
    .trim()
    .min(10)
    .max(10_000)
    .refine(hasOnlyKnownPlaceholders, "Unknown email placeholder"),
});

export interface EmailTemplateView extends EmailTemplateDef {
  type: EmailTemplateType;
  isCustom: boolean;
}

export interface EmailSettingsView {
  companyName: string;
  senderEmail: string;
  isCustomIdentity: boolean;
  templates: EmailTemplateView[];
}

// Fallback chain: SystemSetting (DB, in-app config) -> env -> default.
async function environmentIdentity() {
  const [companyName, senderEmail] = await Promise.all([
    resolveCompanyName(),
    resolveGmailSendFrom(),
  ]);
  return {
    companyName,
    senderEmail: senderEmail ?? "",
  };
}

export async function resolveRecruiterEmailIdentity(userId: string) {
  const custom = await prisma.recruiterEmailSettings.findUnique({
    where: { userId },
  });
  const fallback = await environmentIdentity();
  return {
    companyName: custom?.companyName || fallback.companyName,
    senderEmail: custom?.senderEmail || fallback.senderEmail,
  };
}

async function resolveTemplates(userId: string): Promise<EmailTemplateView[]> {
  const [custom, global] = await Promise.all([
    prisma.recruiterEmailTemplate.findMany({
      where: { ownerId: userId, active: true },
      orderBy: { version: "desc" },
    }),
    prisma.emailTemplate.findMany({
      where: { active: true },
      orderBy: { version: "desc" },
    }),
  ]);

  return EmailTemplateTypeSchema.options.map((type) => {
    const owned = custom.find((template) => template.type === type);
    const shared = global.find((template) => template.type === type);
    const source = owned ?? shared ?? DEFAULT_EMAIL_TEMPLATES[type];
    return {
      type,
      name: source.name,
      version: source.version,
      subjectTemplate: source.subjectTemplate,
      bodyTemplate: source.bodyTemplate,
      isCustom: Boolean(owned),
    };
  });
}

export async function getEmailSettingsForUser(
  user: AuthContext,
): Promise<EmailSettingsView> {
  const [customIdentity, identity, templates] = await Promise.all([
    prisma.recruiterEmailSettings.findUnique({ where: { userId: user.id } }),
    resolveRecruiterEmailIdentity(user.id),
    resolveTemplates(user.id),
  ]);
  return {
    ...identity,
    isCustomIdentity: Boolean(customIdentity),
    templates,
  };
}

export async function updateEmailIdentity(user: AuthContext, input: unknown) {
  const data = UpdateEmailIdentitySchema.parse(input);
  return prisma.recruiterEmailSettings.upsert({
    where: { userId: user.id },
    update: data,
    create: { userId: user.id, ...data },
  });
}

export async function saveRecruiterEmailTemplate(
  user: AuthContext,
  input: unknown,
) {
  const data = SaveEmailTemplateSchema.parse(input);
  return prisma.$transaction(async (tx) => {
    const latest = await tx.recruiterEmailTemplate.aggregate({
      where: { ownerId: user.id, type: data.type },
      _max: { version: true },
    });
    const version = (latest._max.version ?? 0) + 1;
    await tx.recruiterEmailTemplate.updateMany({
      where: { ownerId: user.id, type: data.type, active: true },
      data: { active: false },
    });
    return tx.recruiterEmailTemplate.create({
      data: { ownerId: user.id, version, active: true, ...data },
    });
  });
}

export async function resolveRecruiterEmailTemplate(
  userId: string,
  type: EmailTemplateType,
): Promise<EmailTemplateDef> {
  const custom = await prisma.recruiterEmailTemplate.findFirst({
    where: { ownerId: userId, type, active: true },
    orderBy: { version: "desc" },
  });
  if (custom) return custom;

  const shared = await prisma.emailTemplate.findFirst({
    where: { type, active: true },
    orderBy: { version: "desc" },
  });
  return shared ?? DEFAULT_EMAIL_TEMPLATES[type];
}
