import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import {
  getApplicationForUser,
} from "@/services/application.service";
import { allowedHrDecisions } from "@/domain/transitions";
import { isImageResumeType } from "@/services/resume.service";
import { DecisionForm } from "./decision-form";
import { InterviewCard } from "./interview-card";
import { getInterviewForUser } from "@/services/interview.service";
import { NoteForm } from "./note-form";
import { ParseAction } from "./parse-action";
import { CandidateForm } from "./candidate-form";
import { LinkButton } from "@/components/ui/link-button";
import {
  ApplicationStatusBadge,
  RecommendationBadge,
  ParseStatusBadge,
} from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { ResumePdfFrame } from "@/components/resume-pdf-frame";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Download,
  Mail,
  MapPin,
  Phone,
  StickyNote,
} from "lucide-react";
import { EvaluationSection, type EvalData } from "./evaluation-section";
import { ApplicationViewTracker } from "./application-view-tracker";
import { EmailSection, type EmailHistoryItem } from "./email-section";

export const dynamic = "force-dynamic";

const DECISION_LABELS: Record<string, string> = {
  SHORTLIST: "Shortlist",
  INTERVIEW: "Phỏng vấn",
  REJECT: "Từ chối",
  HOLD: "Tạm hoãn",
};

const fmtDate = (d: Date) => new Date(d).toLocaleString("vi-VN");

export default async function ApplicationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ warn?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const app = await getApplicationForUser(id, user);
  if (!app) notFound();

  // P2.2: warnings doc tu DB (parseWarnings, persist) + query string (redirect sau upload).
  const dbWarnings: string[] = Array.isArray(app.resumeFile?.parseWarnings)
    ? (app.resumeFile.parseWarnings as string[])
    : [];
  const queryWarnings = sp.warn ? sp.warn.split("|") : [];
  const warnings = [...new Set([...dbWarnings, ...queryWarnings])];

  const allowedDecisions = allowedHrDecisions(app.status);

  // Lich phong van hien hanh (neu co) - Phase 6.
  const interviewScheduleRow = await getInterviewForUser(id, user).catch(() => null);
  const interviewDto = interviewScheduleRow
    ? {
        scheduledAt: interviewScheduleRow.scheduledAt.toISOString(),
        durationMin: interviewScheduleRow.durationMin,
        location: interviewScheduleRow.location,
        notes: interviewScheduleRow.notes,
        status: interviewScheduleRow.status,
        reminderSentAt: interviewScheduleRow.reminderSentAt?.toISOString() ?? null,
      }
    : null;
  const lockedMessage =
    app.status === "UPLOADED"
      ? "Hồ sơ cần được phân tích xong trước khi có thể quyết định."
      : app.status === "REJECTED"
        ? "Hồ sơ đã bị từ chối, không còn quyết định nào được phép."
        : undefined;
  const canReparse =
    !!app.resumeFile &&
    (app.resumeFile.parseStatus === "PENDING" ||
      app.resumeFile.parseStatus === "FAILED") &&
    (app.status === "UPLOADED" || app.status === "PARSED");
  const parseReady =
    !!app.resumeFile &&
    app.resumeFile.parseStatus === "SUCCESS" &&
    !!app.resumeFile.parseArtifact;
  const kb = app.resumeFile
    ? `${(app.resumeFile.fileSize / 1024).toFixed(0)} KB`
    : "";

  // Phase 5.5: email tuyển dụng chi kha dung khi current HR-controlled status
  // cho phep (INTERVIEW -> mời phỏng vấn; REJECTED -> thư cảm ơn). Khong bao gio
  // tu SCREENED hay theo AI recommendation.
  const emailTemplateType =
    app.status === "INTERVIEW"
      ? ("INTERVIEW_INVITATION" as const)
      : app.status === "REJECTED"
        ? ("REJECTION_THANK_YOU" as const)
        : null;
  const emailHistory: EmailHistoryItem[] = app.outboundEmails.map((e) => ({
    id: e.id,
    templateType: e.templateType,
    templateVersion: e.templateVersion,
    recipient: e.recipient,
    sender: e.sender,
    subject: e.subject,
    status: e.status,
    providerMessageId: e.providerMessageId,
    lastError: e.lastError,
    sentAt: e.sentAt ? e.sentAt.toISOString() : null,
    failedAt: e.failedAt ? e.failedAt.toISOString() : null,
    confirmedAt: e.confirmedAt.toISOString(),
    attempts: e.attempts,
  }));

  return (
    <div className="space-y-6">
      <ApplicationViewTracker applicationId={app.id} />
      <div>
        <LinkButton href="/applications" variant="ghost" size="sm">
          <ArrowLeft className="size-4" /> Quay lại danh sách
        </LinkButton>
      </div>

      {warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            {warnings.filter((w) => w !== "CANDIDATE_EMAIL_CONFLICT").length > 0 && (
              <p>
                Có thông tin cần kiểm tra sau khi quét CV. Vui lòng xem lại
                phần thông tin ứng viên.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{app.candidate.fullName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ứng tuyển{" "}
            <a href={`/jobs/${app.job.id}`} className="font-medium text-primary hover:underline">
              {app.job.title}
            </a>{" "}
            · nộp {fmtDate(app.createdAt)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ApplicationStatusBadge status={app.status} />
            <RecommendationBadge recommendation={app.currentRecommendation} />
            {app.currentScore !== null && app.evaluations[0]?.status !== "SUCCESS" && (
              <Badge variant="outline">Điểm AI: {app.currentScore}</Badge>
            )}
          </div>
        </div>
      </div>

      <EvaluationSection
        appId={app.id}
        evaluation={app.evaluations[0] ? toEvalData(app.evaluations[0]) : null}
        canEvaluate={parseReady}
        parseReady={parseReady}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {/* Resume */}
          <Card>
            <CardHeader>
              <CardTitle>CV ứng viên</CardTitle>
            </CardHeader>
            <CardContent>
              {app.resumeFile ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Download className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="break-all text-sm font-medium">{app.resumeFile.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {kb} · <ParseStatusBadge status={app.resumeFile.parseStatus} />
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canReparse && <ParseAction appId={app.id} />}
                    <a
                      href={`/api/applications/${app.id}/resume`}
                      className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:bg-muted"
                    >
                      <Download className="size-4" /> Tải xuống
                    </a>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Chưa có file CV.</p>
              )}

              {app.resumeFile && (
                <details
                  className="mt-3 rounded-md border border-border bg-muted/40 p-3"
                  open
                >
                  <summary className="cursor-pointer text-sm font-medium">
                    Xem trước CV
                  </summary>
                  {app.resumeFile.fileName.toLowerCase().endsWith(".pdf") ? (
                    <ResumePdfFrame
                      infoUrl={`/api/applications/${app.id}/resume?info=1`}
                      src={`/api/applications/${app.id}/resume?inline=1`}
                    />
                  ) : isImageResumeType(app.resumeFile.fileType) ? (
                    // Phase 5.6: CV anh xem truc tiep bang <img> (trinh duyet tu hien).
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={`/api/applications/${app.id}/resume?inline=1`}
                      alt="Xem trước CV"
                      className="mt-2 max-h-[70vh] w-auto max-w-full rounded-md border border-border"
                    />
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">
                      File DOCX không xem trước trực tiếp được trong trình duyệt.
                      Vui lòng dùng nút &quot;Tải xuống&quot; để mở file.
                    </p>
                  )}
                </details>
              )}

              {app.resumeFile?.parseStatus === "FAILED" &&
                app.resumeFile.parseError && (
                  <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {app.resumeFile.parseError}
                  </p>
                )}

              {app.resumeFile?.parseStatus === "SUCCESS" &&
                app.resumeFile.parsedText && (
                  <details className="mt-3 rounded-md border border-border bg-muted/40 p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Nội dung đã phân tích
                    </summary>
                    <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-muted-foreground">
                      {app.resumeFile.parsedText}
                    </pre>
                  </details>
                )}

              {app.resumeFile?.parseStatus === "SUCCESS" &&
                app.resumeFile.parseArtifact && (
                  <details className="mt-3 rounded-md border border-border bg-muted/40 p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Dữ liệu phân tích (Parse Artifact)
                    </summary>
                    <ParseArtifactView data={app.resumeFile.parseArtifact as ParseArtifactData} />
                  </details>
                )}
            </CardContent>
          </Card>

          {/* Decisions */}
          <Card>
            <CardHeader>
              <CardTitle>Quyết định tuyển dụng</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <DecisionForm appId={app.id} allowed={allowedDecisions} lockedMessage={lockedMessage} />
              {app.status === "INTERVIEW" && (
                <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <CalendarClock className="size-4 text-primary" /> Lịch phỏng vấn
                  </h3>
                  <InterviewCard appId={app.id} initial={interviewDto} />
                </div>
              )}
              {app.decisions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Chưa có quyết định nào.
                </p>
              ) : (
                <ul className="space-y-3">
                  {app.decisions.map((d) => (
                    <li
                      key={d.id}
                      className="rounded-md border border-border bg-muted/40 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <Badge variant="default">
                          {DECISION_LABELS[d.decision] ?? d.decision}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {fmtDate(d.createdAt)}
                        </span>
                      </div>
                      {d.reason && (
                        <p className="mt-2 text-sm text-muted-foreground">
                          {d.reason}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Recruitment email (Phase 5.5): chi hien thi khi status HR cho phep */}
  {(emailTemplateType || emailHistory.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle>Email tuyển dụng</CardTitle>
              </CardHeader>
              <CardContent>
                <EmailSection
                  appId={app.id}
                  templateType={emailTemplateType}
                  candidateEmail={app.candidate.email}
                  history={emailHistory}
                />
              </CardContent>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          {/* Candidate info */}
          <Card>
            <CardHeader>
              <CardTitle>Thông tin ứng viên</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2 text-sm">
                {app.candidate.email && (
                  <a href={`mailto:${app.candidate.email}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
                    <Mail className="size-4" /> {app.candidate.email}
                  </a>
                )}
                {app.candidate.phone && (
                  <a href={`tel:${app.candidate.phone}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground">
                    <Phone className="size-4" /> {app.candidate.phone}
                  </a>
                )}
                {app.candidate.location && (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <MapPin className="size-4" /> {app.candidate.location}
                  </p>
                )}
                {app.candidate.linkedinUrl && (
                  <a href={app.candidate.linkedinUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-primary">
                    LinkedIn · {app.candidate.linkedinUrl}
                  </a>
                )}
                {app.candidate.githubUrl && (
                  <a href={app.candidate.githubUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-primary">
                    GitHub · {app.candidate.githubUrl}
                  </a>
                )}
                {app.candidate.portfolioUrl && (
                  <a href={app.candidate.portfolioUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-primary">
                    Portfolio · {app.candidate.portfolioUrl}
                  </a>
                )}
              </div>
              <hr className="border-border" />
              <CandidateForm candidate={app.candidate} appId={app.id} />
            </CardContent>
          </Card>

          {/* Notes */}
          <Card>
            <CardHeader>
              <CardTitle>Ghi chú</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <NoteForm appId={app.id} />
              {app.notes.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <StickyNote className="size-4" /> Chưa có ghi chú.
                </p>
              ) : (
                <ul className="space-y-3">
                  {app.notes.map((n) => (
                    <li key={n.id} className="rounded-md border border-border bg-muted/40 p-3">
                      <p className="text-sm">{n.content}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {n.author.name} · {fmtDate(n.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

        </div>
      </div>
    </div>
  );
}


// P2.2: debug view hien thi Parse Artifact (PHASE_3_TO_4_DESIGN.md Section 3):
// deterministic fields + warnings + blocks/regions. KHONG hien section-splitting
// (do la trach nhiem Phase 4 - AI).
function toEvalData(e: {
  id: string;
  status: string;
  provider: string | null;
  model: string | null;
  score: number | null;
  recommendation: string | null;
  summary: string | null;
  criteria: unknown;
  candidatePatches: unknown;
  matchedSkills: unknown;
  missingSkills: unknown;
  strengths: unknown;
  weaknesses: unknown;
  interviewQuestions: unknown;
  errorMessage: string | null;
  completedAt: Date | null;
  promptVersion: string | null;
  schemaVersion: string | null;
}): EvalData {
  return {
    id: e.id,
    status: e.status as EvalData["status"],
    provider: e.provider,
    model: e.model,
    score: e.score,
    recommendation: e.recommendation,
    summary: e.summary,
    criteria: e.criteria as EvalData["criteria"],
    candidatePatches: e.candidatePatches as EvalData["candidatePatches"],
    matchedSkills: e.matchedSkills as EvalData["matchedSkills"],
    missingSkills: e.missingSkills as EvalData["missingSkills"],
    strengths: e.strengths as EvalData["strengths"],
    weaknesses: e.weaknesses as EvalData["weaknesses"],
    interviewQuestions: e.interviewQuestions as EvalData["interviewQuestions"],
    errorMessage: e.errorMessage,
    completedAt: e.completedAt,
    promptVersion: e.promptVersion,
    schemaVersion: e.schemaVersion,
  };
}

type DeterministicFieldData = {
  field: string;
  value: string;
  confidence: string;
  sourceBlockIds: string[];
};
type RegionOrderData = { regionIds: string[]; confidence: number };
type ParseArtifactData = {
  schemaVersion?: string;
  parserVersion?: string;
  deterministicFields?: DeterministicFieldData[];
  warnings?: string[];
  blocks?: Array<{ id: string; regionId?: string; text: string }>;
  regionOrderCandidates?: RegionOrderData[];
};

// Nhan tieng Viet cho warning codes (Phase 5.6: them AI_TRANSCRIBED).
const WARNING_LABELS: Record<string, string> = {
  AI_TRANSCRIBED: "CV được đọc bằng AI (ảnh/PDF scan) — nên kiểm tra lại nội dung.",
  TEXT_LAYER_LOW_QUALITY: "Lớp văn bản của CV chất lượng thấp.",
  OCR_RECOMMENDED: "Nên dùng CV có lớp văn bản chuẩn để phân tích chính xác hơn.",
};
function warningLabel(code: string): string {
  return WARNING_LABELS[code] ?? code;
}

function ParseArtifactView({ data }: { data: ParseArtifactData }) {
  const fields = data.deterministicFields ?? [];
  const warnings = data.warnings ?? [];
  return (
    <div className="mt-2 space-y-2 text-xs">
      {(data.schemaVersion || data.parserVersion) && (
        <p className="text-muted-foreground">
          {data.schemaVersion} · {data.parserVersion}
        </p>
      )}
      {fields.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Trường nhận diện (deterministic)
          </p>
          <ul className="mt-1 space-y-1">
            {fields.map((f, i) => (
              <li key={i} className="rounded border border-border bg-card px-2 py-1">
                <span className="font-medium">{f.field}</span>
                <span
                  className={`ml-2 rounded px-1 py-0.5 text-xs font-semibold ${
                    f.confidence === "HIGH"
                      ? "bg-emerald-100 text-emerald-700"
                      : f.confidence === "MEDIUM"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {f.confidence}
                </span>
                <span className="block text-muted-foreground">{f.value}</span>
                {f.sourceBlockIds.length > 0 && (
                  <span className="block text-xs text-muted-foreground">
                    blocks: {f.sourceBlockIds.join(", ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Warnings</p>
          <ul className="mt-1 space-y-0.5">
            {warnings.map((w, i) => (
              <li key={i} className="text-amber-700">{warningLabel(w)}</li>
            ))}
          </ul>
        </div>
      )}
      {data.blocks && data.blocks.length > 0 && (
        <p className="text-muted-foreground">
          {data.blocks.length} text blocks{" "}
          {data.regionOrderCandidates && data.regionOrderCandidates.length > 0
            ? `· ${data.regionOrderCandidates.length} region candidate(s)`
            : ""}
        </p>
      )}
    </div>
  );
}
