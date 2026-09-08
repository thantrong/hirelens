import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type {
  ApplicationStatus,
  FitRecommendation,
  JobStatus,
  ParseStatus,
} from "@/domain/enums";

const APP_STATUS_META: Record<ApplicationStatus, { label: string; variant: BadgeVariant }> = {
  UPLOADED: { label: "Đã tải lên", variant: "secondary" },
  PARSED: { label: "Đã phân tích", variant: "info" },
  SCREENED: { label: "Đã sàng lọc", variant: "info" },
  SHORTLISTED: { label: "Shortlist", variant: "success" },
  INTERVIEW: { label: "Phỏng vấn", variant: "warning" },
  REJECTED: { label: "Từ chối", variant: "danger" },
  HOLD: { label: "Tạm hoãn", variant: "outline" },
};

const REC_META: Record<FitRecommendation, { label: string; variant: BadgeVariant }> = {
  STRONG_FIT: { label: "Phù hợp mạnh", variant: "success" },
  POTENTIAL_FIT: { label: "Có tiềm năng", variant: "warning" },
  NOT_FIT: { label: "Không phù hợp", variant: "danger" },
  UNKNOWN: { label: "Chưa đánh giá", variant: "secondary" },
};

const JOB_STATUS_META: Record<JobStatus, { label: string; variant: BadgeVariant }> = {
  OPEN: { label: "Đang tuyển", variant: "success" },
  CLOSED: { label: "Đã đóng", variant: "secondary" },
};

const PARSE_META: Record<ParseStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "Chờ phân tích", variant: "secondary" },
  SUCCESS: { label: "Đã phân tích", variant: "success" },
  FAILED: { label: "Phân tích lỗi", variant: "danger" },
};

export function ApplicationStatusBadge({ status }: { status: ApplicationStatus }) {
  const m = APP_STATUS_META[status];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

export function RecommendationBadge({ recommendation }: { recommendation: FitRecommendation }) {
  const m = REC_META[recommendation];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const m = JOB_STATUS_META[status];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

export function ParseStatusBadge({ status }: { status: ParseStatus }) {
  const m = PARSE_META[status];
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

const JOB_LEVEL_LABELS: Record<string, string> = {
  INTERN: "Thực tập sinh",
  FRESHER: "Fresher",
  JUNIOR: "Junior",
  MIDDLE: "Middle",
  SENIOR: "Senior",
};

export function jobLevelLabel(level: string): string {
  return JOB_LEVEL_LABELS[level] ?? level;
}

// Phase 6 - JD chi tiet: nhan hinh thuc lam viec (re-export tu domain de UI
// dung mot nguon duy nhat, khong hard-code rai rac).
import { WORK_TYPE_LABELS, type WorkType } from "@/domain/enums";
export function workTypeLabel(workType: string): string {
  return WORK_TYPE_LABELS[workType as WorkType] ?? workType;
}
