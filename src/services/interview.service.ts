// Lich phong van + email nhac lich tu dong.
// - Mo ho so co nhieu nhat 1 lich hien hanh (unique applicationId).
// - Reminder quet theo lo (sweep): SCHEDULED, chua gui, con thoi gian trong cua so
//   REMINDER_WINDOW_H; idempotent bang updateMany co dieu kien reminderSentAt=null.
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getOutboundEmailProvider } from "@/infrastructure/outbound";
import type { AuthContext } from "@/services/job.service";
import { resolveCompanyName, resolveOutboundSender } from "@/services/outbound-email.service";

export const REMINDER_WINDOW_H = 24;

export const ScheduleInterviewInputSchema = z.object({
  // datetime-local tu client: "2026-08-30T09:30"
  scheduledAt: z.coerce.date(),
  durationMin: z.coerce.number().int().min(15).max(480).default(60),
  location: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
});
export type ScheduleInterviewInput = z.infer<typeof ScheduleInterviewInputSchema>;

function accessScope(user: AuthContext) {
  return user.role === "ADMIN" ? {} : { job: { createdById: user.id } };
}

async function loadAppForUser(appId: string, user: AuthContext) {
  const app = await prisma.application.findFirst({
    where: { id: appId, ...accessScope(user) },
    include: { candidate: true, job: true },
  });
  if (!app) throw new Error("APPLICATION_NOT_FOUND");
  return app;
}

export async function getInterviewForUser(appId: string, user: AuthContext) {
  await loadAppForUser(appId, user);
  return prisma.interviewSchedule.findUnique({ where: { applicationId: appId } });
}

export async function scheduleInterviewForUser(
  appId: string,
  user: AuthContext,
  input: unknown,
) {
  const data = ScheduleInterviewInputSchema.parse(input);
  const app = await loadAppForUser(appId, user);
  // Cho phep dat lai lich da huy: upsert theo applicationId.
  return prisma.interviewSchedule.upsert({
    where: { applicationId: appId },
    create: {
      applicationId: appId,
      scheduledAt: data.scheduledAt,
      durationMin: data.durationMin,
      location: data.location ?? null,
      notes: data.notes ?? null,
      status: "SCHEDULED",
      reminderSentAt: null,
      createdById: user.id,
    },
    update: {
      scheduledAt: data.scheduledAt,
      durationMin: data.durationMin,
      location: data.location ?? null,
      notes: data.notes ?? null,
      status: "SCHEDULED",
      reminderSentAt: null, // doi lich moi -> quet lai reminder
    },
  }).then((schedule) => ({ schedule, candidate: app.candidate }));
}

export async function cancelInterviewForUser(appId: string, user: AuthContext) {
  await loadAppForUser(appId, user);
  const updated = await prisma.interviewSchedule.updateMany({
    where: { applicationId: appId, status: "SCHEDULED" },
    data: { status: "CANCELLED" },
  });
  if (updated.count === 0) throw new Error("INTERVIEW_NOT_SCHEDULED");
  return { ok: true as const };
}

function fmtDateTimeVi(d: Date) {
  return new Intl.DateTimeFormat("vi-VN", {
    weekday: "long", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

async function composeReminder(scheduleId: string) {
  const schedule = await prisma.interviewSchedule.findUnique({
    where: { id: scheduleId },
    include: { application: { include: { candidate: true, job: true } } },
  });
  if (!schedule || schedule.status !== "SCHEDULED") {
    return { ok: false as const, error: "INTERVIEW_NOT_SCHEDULED" };
  }
  const { application } = schedule;
  if (!application.candidate.email) {
    return { ok: false as const, error: "CANDIDATE_EMAIL_REQUIRED" };
  }
  const [sender, companyName] = await Promise.all([
    resolveOutboundSender(),
    resolveCompanyName(),
  ]);
  if (!sender) return { ok: false as const, error: "EMAIL_SENDER_UNCONFIGURED" };

  const whenText = `${fmtDateTimeVi(schedule.scheduledAt)} (du kien ${schedule.durationMin} phut)`;
  const lines = [
    `Kinh gui ${application.candidate.fullName || "Ung vien"},`,
    "",
    `Ho so cua ban cho vi tri ${application.job.title} da duoc duyet phong van.`,
    "",
    `Thoi gian: ${whenText}`,
    ...(schedule.location ? [`Dia chi/Link: ${schedule.location}`] : []),
    ...(schedule.notes ? ["", `Ghi chu: ${schedule.notes}`] : []),
    "",
    "Neu thoi gian khong phu hop, vui long phan hoi email nay de sap xep lai.",
    "",
    "Tran trong,",
    companyName,
  ];
  return {
    ok: true as const,
    to: application.candidate.email,
    from: sender,
    subject: `[${companyName}] Nhac lich phong van – ${application.job.title}`,
    body: lines.join("\n"),
  };
}

// Gui 1 reminder. Idempotent: ai thang cap updateMany (reminderSentAt null) thi gui;
// neu 2 sweep chay song song chi 1 thang cap va gui that su.
export async function sendInterviewReminderInternal(
  scheduleId: string,
  now = new Date(),
) {
  const claimed = await prisma.interviewSchedule.updateMany({
    where: {
      id: scheduleId,
      status: "SCHEDULED",
      reminderSentAt: null,
      scheduledAt: { gte: now },
    },
    data: { reminderSentAt: now },
  });
  if (claimed.count === 0) return { ok: true as const, skipped: true };
  const mail = await composeReminder(scheduleId);
  if (!mail.ok) {
    // tra lai co hoi quet sau (khong danh dau da gui khi that bai)
    await prisma.interviewSchedule.updateMany({
      where: { id: scheduleId, status: "SCHEDULED" },
      data: { reminderSentAt: null },
    });
    return mail;
  }
  try {
    const provider = await getOutboundEmailProvider();
    await provider.send({ to: mail.to, from: mail.from, subject: mail.subject, body: mail.body });
    return { ok: true as const, skipped: false, to: mail.to };
  } catch (error) {
    await prisma.interviewSchedule.updateMany({
      where: { id: scheduleId, status: "SCHEDULED" },
      data: { reminderSentAt: null },
    });
    return { ok: false as const, error: error instanceof Error ? error.message.slice(0, 300) : "SEND_FAILED" };
  }
}

export interface ReminderSweepResult {
  due: number;
  sent: number;
  failed: string[];
}

export async function runDueInterviewReminders(now = new Date()): Promise<ReminderSweepResult> {
  const horizon = new Date(now.getTime() + REMINDER_WINDOW_H * 3600_000);
  const due = await prisma.interviewSchedule.findMany({
    where: {
      status: "SCHEDULED",
      reminderSentAt: null,
      scheduledAt: { gte: now, lte: horizon },
    },
    select: { id: true },
    take: 100,
    orderBy: { scheduledAt: "asc" },
  });
  const failed: string[] = [];
  let sent = 0;
  for (const item of due) {
    const res = await sendInterviewReminderInternal(item.id, now);
    if (res.ok) sent += "skipped" in res && res.skipped ? 0 : 1;
    else failed.push(`${item.id}:${res.error}`);
  }
  return { due: due.length, sent, failed };
}
