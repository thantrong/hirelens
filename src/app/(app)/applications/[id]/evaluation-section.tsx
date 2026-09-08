// Server component for the Phase 4 AI screening report.
import type { ReactNode } from "react";
import { EvaluationAction } from "./evaluation-action";
import { PatchAction } from "./patch-action";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  FileText,
  Loader2,
  MessageCircleQuestion,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";

export type EvalPatch = {
  field: string;
  value: string;
  confidence: number;
  status: string;
  evidence?: Array<{ sourceIds: string[]; excerpt: string }>;
};
export type EvalCriterion = {
  key: string;
  score: number;
  explanation: string;
  evidence?: Array<{ sourceIds: string[]; excerpt: string }>;
};
export type EvalReq = {
  requirement: string;
  evidence?: Array<{ sourceIds: string[]; excerpt: string }>;
};
export type EvalStrength = {
  title: string;
  detail: string;
  evidence?: Array<{ sourceIds: string[]; excerpt: string }>;
};
export type EvalQuestion = { question: string; purpose?: string };

export type EvalData = {
  id: string;
  status: "PENDING" | "SUCCESS" | "FAILED";
  provider: string | null;
  model: string | null;
  score: number | null;
  recommendation: string | null;
  summary: string | null;
  criteria: EvalCriterion[] | null;
  candidatePatches: EvalPatch[] | null;
  matchedSkills: EvalReq[] | null;
  missingSkills: Array<{ requirement: string; importance?: string }> | null;
  strengths: EvalStrength[] | null;
  weaknesses: EvalStrength[] | null;
  interviewQuestions: EvalQuestion[] | null;
  errorMessage: string | null;
  completedAt: Date | null;
  promptVersion: string | null;
  schemaVersion: string | null;
};

const CRITERION_LABELS: Record<string, string> = {
  requiredSkills: "Kỹ năng bắt buộc",
  experience: "Kinh nghiệm liên quan",
  projects: "Dự án liên quan",
  education: "Học vấn và chứng chỉ",
  niceToHave: "Kỹ năng ưu tiên",
  evidenceQuality: "Chất lượng bằng chứng",
};

const FIELD_LABELS: Record<string, string> = {
  email: "Email",
  phone: "Số điện thoại",
  location: "Địa điểm",
  linkedinUrl: "LinkedIn",
  githubUrl: "GitHub",
  portfolioUrl: "Portfolio",
};

const PATCH_STATUS: Record<string, { label: string; cls: string }> = {
  NEEDS_REVIEW: { label: "Chờ xác nhận", cls: "border-amber-200 bg-amber-50 text-amber-700" },
  APPLIED: { label: "Đã cập nhật", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  REJECTED_STALE: { label: "Đã có dữ liệu", cls: "border-border bg-muted text-muted-foreground" },
  REJECTED_BY_HR: { label: "Đã bỏ qua", cls: "border-border bg-muted text-muted-foreground" },
  REJECTED_INVALID: { label: "Không hợp lệ", cls: "border-red-200 bg-red-50 text-red-700" },
  REJECTED_CONFLICT: { label: "Trạng thái cũ: trùng dữ liệu", cls: "border-border bg-muted text-muted-foreground" },
};

const REC_LABELS: Record<
  string,
  { label: string; cls: string; description: string }
> = {
  STRONG_FIT: {
    label: "Phù hợp cao",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
    description: "Nên ưu tiên xem xét cho vòng tiếp theo.",
  },
  POTENTIAL_FIT: {
    label: "Có tiềm năng",
    cls: "border-amber-200 bg-amber-50 text-amber-700",
    description: "Có điểm phù hợp nhưng cần xác minh thêm.",
  },
  NOT_FIT: {
    label: "Chưa phù hợp",
    cls: "border-red-200 bg-red-50 text-red-700",
    description: "Chưa đáp ứng đủ yêu cầu của vị trí hiện tại.",
  },
  UNKNOWN: {
    label: "Chưa xác định",
    cls: "border-border bg-muted text-muted-foreground",
    description: "Chưa đủ dữ liệu để đưa ra khuyến nghị.",
  },
};

function safeMessage(code: string): string {
  switch (code) {
    case "AI_PROVIDER_TIMEOUT":
      return "Nhà cung cấp AI phản hồi quá chậm. Vui lòng thử lại.";
    case "AI_INVALID_JSON":
      return "AI trả về dữ liệu không hợp lệ. Vui lòng thử lại.";
    case "AI_SCHEMA_INVALID":
      return "Kết quả AI không đúng định dạng. Vui lòng thử lại.";
    case "AI_EVIDENCE_INVALID":
      return "Kết quả AI không khớp bằng chứng trong CV. Vui lòng thử lại.";
    case "AI_PROVIDER_UNAVAILABLE":
      return "Dịch vụ AI chưa được cấu hình hoặc không khả dụng. Vui lòng kiểm tra khóa API trong trang Cấu hình.";
    case "AI_RATE_LIMITED":
      return "Đã đạt giới hạn AI demo. Vui lòng thử lại sau.";
    case "AI_INPUT_TOO_LARGE":
      return "CV vượt quá giới hạn đầu vào AI của bản demo.";
    default:
      return "Đánh giá thất bại. Vui lòng thử lại.";
  }
}

function scoreColor(score: number): string {
  if (score >= 80) return "bg-emerald-500";
  if (score >= 60) return "bg-amber-500";
  return "bg-red-500";
}

function SectionHeading({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-base font-semibold">
      <span className="text-muted-foreground">{icon}</span>
      {children}
    </h4>
  );
}

function EvidenceList({
  evidence,
}: {
  evidence?: Array<{ sourceIds: string[]; excerpt: string }>;
}) {
  if (!evidence || evidence.length === 0) return null;
  return (
    <details className="group mt-3">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-primary hover:underline">
        <FileText className="size-3.5" />
        Xem bằng chứng ({evidence.length})
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-2 space-y-2">
        {evidence.map((item, index) => (
          <li
            key={`${item.sourceIds.join("-")}-${index}`}
            className="border-l-2 border-primary/30 pl-3 text-xs text-muted-foreground"
          >
            <p className="max-h-32 overflow-auto whitespace-pre-wrap break-words leading-relaxed">
              “{item.excerpt}”
            </p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {item.sourceIds.join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function EvaluationSection({
  appId,
  evaluation,
  canEvaluate,
  parseReady,
}: {
  appId: string;
  evaluation: EvalData | null;
  canEvaluate: boolean;
  parseReady: boolean;
}) {
  const demo =
    process.env.AI_DEMO_ONLY === "true" ||
    (evaluation?.model ?? "").includes("free") ||
    evaluation?.provider === "opencode-zen";
  const recommendation =
    REC_LABELS[evaluation?.recommendation ?? "UNKNOWN"] ?? REC_LABELS.UNKNOWN;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border p-5 sm:p-6">
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-5 text-primary" /> Đánh giá mức độ phù hợp
        </CardTitle>
        {evaluation && demo && <Badge variant="warning">Mô hình thử nghiệm</Badge>}
      </CardHeader>
      <CardContent className="space-y-6 p-5 sm:p-6">
        {demo && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>Chỉ sử dụng CV đã ẩn danh hoặc có sự đồng ý của ứng viên.</span>
          </div>
        )}

        {!parseReady && (
          <p className="text-sm text-muted-foreground">
            CV cần được phân tích thành công trước khi chạy đánh giá.
          </p>
        )}

        {evaluation === null && parseReady && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Chưa có kết quả đối chiếu CV với yêu cầu tuyển dụng.
            </p>
            <EvaluationAction appId={appId} label="Chạy đánh giá" disabled={!canEvaluate} />
          </div>
        )}

        {evaluation?.status === "PENDING" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Đang phân tích CV và đối chiếu với yêu cầu tuyển dụng...
          </div>
        )}

        {evaluation?.status === "FAILED" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{safeMessage(evaluation.errorMessage ?? "")}</span>
            </div>
            <EvaluationAction appId={appId} label="Đánh giá lại" variant="secondary" />
          </div>
        )}

        {evaluation?.status === "SUCCESS" && (
          <>
            <section className="grid gap-5 lg:grid-cols-[160px_220px_minmax(0,1fr)] lg:items-center">
              <div>
                <p className="text-sm text-muted-foreground">Điểm phù hợp</p>
                <p className="mt-1 text-4xl font-bold leading-none tabular-nums">
                  {evaluation.score ?? "–"}
                  <span className="ml-1 text-base font-medium text-muted-foreground">/100</span>
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Khuyến nghị</p>
                <span className={`mt-1 inline-flex rounded-md border px-2.5 py-1 text-sm font-semibold ${recommendation.cls}`}>
                  {recommendation.label}
                </span>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {recommendation.description}
                </p>
              </div>
              {evaluation.summary && (
                <div className="border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                  <p className="text-sm font-medium">Nhận định tổng quan</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {evaluation.summary}
                  </p>
                </div>
              )}
            </section>

            {evaluation.criteria && evaluation.criteria.length > 0 && (
              <section className="border-t border-border pt-6">
                <SectionHeading icon={<Target className="size-4" />}>Chi tiết tiêu chí</SectionHeading>
                <div className="mt-4 grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
                  {evaluation.criteria.map((criterion) => (
                    <div key={criterion.key} className="min-w-0">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium">{CRITERION_LABELS[criterion.key] ?? criterion.key}</span>
                        <span className="shrink-0 font-semibold">{criterion.score}/100</span>
                      </div>
                      <div
                        className="mt-2 h-2 overflow-hidden rounded bg-muted"
                        role="progressbar"
                        aria-label={CRITERION_LABELS[criterion.key] ?? criterion.key}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={criterion.score}
                      >
                        <div className={`h-full rounded ${scoreColor(criterion.score)}`} style={{ width: `${criterion.score}%` }} />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{criterion.explanation}</p>
                      <EvidenceList evidence={criterion.evidence} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="grid gap-6 border-t border-border pt-6 lg:grid-cols-2">
              <div>
                <SectionHeading icon={<CheckCircle2 className="size-4 text-emerald-600" />}>Yêu cầu đã đáp ứng</SectionHeading>
                {evaluation.matchedSkills?.length ? (
                  <ul className="mt-3 divide-y divide-border border-y border-border">
                    {evaluation.matchedSkills.map((item, index) => (
                      <li key={`${item.requirement}-${index}`} className="py-3 text-sm">
                        <p className="font-medium">{item.requirement}</p>
                        <EvidenceList evidence={item.evidence} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">Chưa xác định được yêu cầu nào đã đáp ứng.</p>
                )}
              </div>
              <div>
                <SectionHeading icon={<CircleAlert className="size-4 text-red-600" />}>Yêu cầu còn thiếu</SectionHeading>
                {evaluation.missingSkills?.length ? (
                  <ul className="mt-3 divide-y divide-border border-y border-border">
                    {evaluation.missingSkills.map((item, index) => (
                      <li key={`${item.requirement}-${index}`} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <span>{item.requirement}</span>
                        {item.importance && (
                          <Badge variant={item.importance === "REQUIRED" ? "danger" : "secondary"}>
                            {item.importance === "REQUIRED" ? "Bắt buộc" : "Ưu tiên"}
                          </Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">Không ghi nhận yêu cầu còn thiếu.</p>
                )}
              </div>
            </section>

            <section className="grid gap-6 border-t border-border pt-6 lg:grid-cols-2">
              <div>
                <SectionHeading icon={<ShieldCheck className="size-4 text-emerald-600" />}>Điểm mạnh</SectionHeading>
                <ul className="mt-3 space-y-4">
                  {(evaluation.strengths ?? []).map((item, index) => (
                    <li key={`${item.title}-${index}`} className="border-l-2 border-emerald-300 pl-3">
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
                      <EvidenceList evidence={item.evidence} />
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <SectionHeading icon={<AlertTriangle className="size-4 text-amber-600" />}>Điểm cần xác minh</SectionHeading>
                <ul className="mt-3 space-y-4">
                  {(evaluation.weaknesses ?? []).map((item, index) => (
                    <li key={`${item.title}-${index}`} className="border-l-2 border-amber-300 pl-3">
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
                      <EvidenceList evidence={item.evidence} />
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {(evaluation.interviewQuestions?.length ?? 0) > 0 && (
              <section className="border-t border-border pt-6">
                <SectionHeading icon={<MessageCircleQuestion className="size-4" />}>Câu hỏi phỏng vấn gợi ý</SectionHeading>
                <ol className="mt-3 grid gap-4 md:grid-cols-2">
                  {evaluation.interviewQuestions!.map((item, index) => (
                    <li key={`${item.question}-${index}`} className="flex gap-3">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{index + 1}</span>
                      <div>
                        <p className="text-sm font-medium leading-relaxed">{item.question}</p>
                        {item.purpose && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Mục đích: {item.purpose}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {(evaluation.candidatePatches?.length ?? 0) > 0 && (
              <section className="border-t border-border pt-6">
                <SectionHeading icon={<FileText className="size-4" />}>Thông tin đề xuất cập nhật</SectionHeading>
                <ul className="mt-3 grid gap-3 md:grid-cols-2">
                  {evaluation.candidatePatches!.map((patch, patchId) => {
                      const status = PATCH_STATUS[patch.status] ?? PATCH_STATUS.REJECTED_INVALID;
                      return (
                        <li key={`${patch.field}-${patchId}`} className="rounded-md border border-border p-3 text-sm">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="break-words"><span className="font-medium">{FIELD_LABELS[patch.field] ?? patch.field}:</span> {patch.value}</p>
                            <Badge className={status.cls}>{status.label}</Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">Độ tin cậy {(patch.confidence * 100).toFixed(0)}%</p>
                          <EvidenceList evidence={patch.evidence} />
                          {patch.status === "NEEDS_REVIEW" && (
                            <div className="mt-3"><PatchAction appId={appId} evaluationId={evaluation.id} patchId={patchId} /></div>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </section>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-5">
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer font-medium hover:text-foreground">Thông tin lần đánh giá</summary>
                <div className="mt-2 space-y-1">
                  <p>{evaluation.provider ?? "AI"} · {evaluation.model ?? "Không rõ model"}</p>
                  {evaluation.completedAt && <p>{new Date(evaluation.completedAt).toLocaleString("vi-VN")}</p>}
                  {(evaluation.promptVersion || evaluation.schemaVersion) && <p>{evaluation.promptVersion ?? ""}{evaluation.schemaVersion ? ` · ${evaluation.schemaVersion}` : ""}</p>}
                </div>
              </details>
              <EvaluationAction appId={appId} label="Đánh giá lại" variant="secondary" force />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
