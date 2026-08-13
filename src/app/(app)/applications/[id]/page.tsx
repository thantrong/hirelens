import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getApplicationForUser } from "@/services/application.service";
import { allowedHrDecisions } from "@/domain/transitions";
import { DecisionForm } from "./decision-form";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AlertTriangle, ArrowLeft, Download, Mail, MapPin, Phone, Sparkles, StickyNote } from "lucide-react";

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
  const kb = app.resumeFile
    ? `${(app.resumeFile.fileSize / 1024).toFixed(0)} KB`
    : "";

  return (
    <div className="space-y-6">
      <div>
        <LinkButton href="/applications" variant="ghost" size="sm">
          <ArrowLeft className="size-4" /> Quay lại danh sách
        </LinkButton>
      </div>

      {warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            {warnings.includes("CANDIDATE_EMAIL_CONFLICT") && (
              <p>
                Email trong CV đã trùng với một ứng viên khác. Hệ thống không
                tự gán email này. Bạn có thể kiểm tra và cập nhật trong phần
                thông tin ứng viên.
              </p>
            )}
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
            {app.currentScore !== null && (
              <Badge variant="outline">Điểm AI: {app.currentScore}</Badge>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Resume */}
          <Card>
            <CardHeader>
              <CardTitle>CV ứng viên</CardTitle>
            </CardHeader>
            <CardContent>
              {app.resumeFile ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Download className="size-5" />
                    </span>
                    <div>
                      <p className="text-sm font-medium">{app.resumeFile.fileName}</p>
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
                    <iframe
                      src={`/api/applications/${app.id}/resume?inline=1`}
                      title={`Xem trước ${app.resumeFile.fileName}`}
                      className="mt-2 h-[70vh] w-full rounded-md border border-border bg-white"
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
        </div>

        <div className="space-y-6">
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

          {/* AI placeholder (Phase 4) */}
          <Card>
            <CardHeader>
              <CardTitle>Đánh giá AI</CardTitle>
            </CardHeader>
            <CardContent>
              {app.evaluations.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Sparkles className="size-4" /> AI screening sẽ có trong giai đoạn tiếp theo.
                </p>
              ) : (
                <EmptyState
                  icon={Sparkles}
                  title="Đã có đánh giá AI"
                  description="Chi tiết sẽ hiển thị trong giai đoạn AI screening."
                />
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
                  className={`ml-2 rounded px-1 py-0.5 text-[10px] font-semibold ${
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
                  <span className="block text-[10px] text-muted-foreground/70">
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
              <li key={i} className="text-amber-700">{w}</li>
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
