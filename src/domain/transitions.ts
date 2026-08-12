// State machine ApplicationStatus - pure function, test khong can DB.
// System dat: UPLOADED -> PARSED -> SCREENED.
// HR dat:     SHORTLISTED / INTERVIEW / REJECTED / HOLD.
// Application.status is a workflow state, not the final hiring decision.
// Chi tiet quyet dinh HR nam trong HrDecision.
import { HrDecisionTypeSchema, type HrDecisionType } from "./enums";
import type { ApplicationStatus } from "./enums";

export type StatusActor = "system" | "hr";

export const SYSTEM_STATUSES: readonly ApplicationStatus[] = [
  "UPLOADED",
  "PARSED",
  "SCREENED",
];

export const HR_STATUSES: readonly ApplicationStatus[] = [
  "SHORTLISTED",
  "INTERVIEW",
  "REJECTED",
  "HOLD",
];

// Danh sach transition hop le (khong phan biet actor).
const TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  UPLOADED: ["PARSED"],
  PARSED: ["SCREENED", "SHORTLISTED", "INTERVIEW", "REJECTED", "HOLD"],
  SCREENED: ["SHORTLISTED", "INTERVIEW", "REJECTED", "HOLD"],
  SHORTLISTED: ["INTERVIEW", "REJECTED"],
  INTERVIEW: ["SHORTLISTED", "REJECTED"],
  REJECTED: [],
  HOLD: ["SHORTLISTED", "REJECTED"],
};

/**
 * Kiem tra transition hop le.
 * - system chi di chuyen giua cac system status (UPLOADED/PARSED/SCREENED).
 * - hr chi co the dua Application vao cac hr status (decision).
 */
export function canTransition(
  from: ApplicationStatus,
  to: ApplicationStatus,
  actor: StatusActor,
): boolean {
  if (from === to) return false;
  const allowed = TRANSITIONS[from];
  if (!allowed || !allowed.includes(to)) return false;

  if (actor === "system") {
    return SYSTEM_STATUSES.includes(from) && SYSTEM_STATUSES.includes(to);
  }
  // actor === "hr": HR khong duoc dat system status, chi dat decision status
  return HR_STATUSES.includes(to);
}

// Map quyet dinh HR -> ApplicationStatus tuong ung. Single source of truth cho
// DecisionService (ghi history) va DecisionForm (render cac lua chon hop le).
export const DECISION_TO_STATUS: Record<HrDecisionType, ApplicationStatus> = {
  SHORTLIST: "SHORTLISTED",
  INTERVIEW: "INTERVIEW",
  REJECT: "REJECTED",
  HOLD: "HOLD",
};

// Cac quyet dinh HR hop le tu mot trang thai hien tai (actor = "hr").
// REJECTED/UPLOADED -> [] ; PARSED/SCREENED -> ca 4 ; SHORTLISTED/INTERVIEW/HOLD -> 2.
export function allowedHrDecisions(from: ApplicationStatus): HrDecisionType[] {
  return HrDecisionTypeSchema.options.filter((d) =>
    canTransition(from, DECISION_TO_STATUS[d], "hr"),
  );
}
