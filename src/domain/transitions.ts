// State machine ApplicationStatus - pure function, test khong can DB.
// System dat: UPLOADED -> PARSED -> SCREENED.
// HR dat:     SHORTLISTED / INTERVIEW / REJECTED / HOLD.
// Application.status is a workflow state, not the final hiring decision.
// Chi tiet quyet dinh HR nam trong HrDecision.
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
