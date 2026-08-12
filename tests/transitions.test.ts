// P2.4: Unit test canTransition - khong can DB.
// Dac biet: system va HR khong duoc chiem quyen cua nhau.
import { describe, it, expect } from "vitest";
import { canTransition, allowedHrDecisions, DECISION_TO_STATUS, SYSTEM_STATUSES, HR_STATUSES } from "@/domain/transitions";
import type { ApplicationStatus } from "@/domain/enums";

describe("canTransition", () => {
  it("system: UPLOADED -> PARSED -> SCREENED hop le", () => {
    expect(canTransition("UPLOADED", "PARSED", "system")).toBe(true);
    expect(canTransition("PARSED", "SCREENED", "system")).toBe(true);
  });

  it("system: khong the nhay co' hoac lui ve status da qua", () => {
    expect(canTransition("UPLOADED", "SCREENED", "system")).toBe(false);
    expect(canTransition("PARSED", "UPLOADED", "system")).toBe(false);
  });

  it("system: khong the dat HR status (chi system status)", () => {
    for (const to of HR_STATUSES) {
      expect(canTransition("SCREENED", to, "system")).toBe(false);
    }
  });

  it("hr: co the dua PARSED/SCREENED vao HR status", () => {
    expect(canTransition("PARSED", "SHORTLISTED", "hr")).toBe(true);
    expect(canTransition("SCREENED", "INTERVIEW", "hr")).toBe(true);
    expect(canTransition("SHORTLISTED", "INTERVIEW", "hr")).toBe(true);
    expect(canTransition("HOLD", "SHORTLISTED", "hr")).toBe(true);
  });

  it("hr: khong the dat system status (khong chiem quyen system)", () => {
    for (const to of SYSTEM_STATUSES) {
      expect(canTransition("UPLOADED", to, "hr")).toBe(false);
      expect(canTransition("PARSED", to, "hr")).toBe(false);
    }
  });

  it("hr: khong the tu REJECTED (trang thai cuoi)", () => {
    expect(canTransition("REJECTED", "SHORTLISTED", "hr")).toBe(false);
  });

  it("transition ve cung trang thai la false", () => {
    expect(canTransition("UPLOADED", "UPLOADED", "system")).toBe(false);
    expect(canTransition("SHORTLISTED", "SHORTLISTED", "hr")).toBe(false);
  });

  it("moi trang thai deu nam trong dung nhom (bat bien)", () => {
    const all: ApplicationStatus[] = [
      "UPLOADED", "PARSED", "SCREENED", "SHORTLISTED", "INTERVIEW", "REJECTED", "HOLD",
    ];
    for (const s of all) {
      const inSystem = SYSTEM_STATUSES.includes(s);
      const inHr = HR_STATUSES.includes(s);
      expect(inSystem || inHr).toBe(true);
      // khong trang thai nao nam o ca hai nhom
      expect(inSystem && inHr).toBe(false);
    }
  });
});

// P1.2 acceptance: DecisionForm chi render nhung quyet dinh hop le theo trang thai.
describe("allowedHrDecisions", () => {
  it("UPLOADED: khong co quyet dinh nao (can parse xong truoc)", () => {
    expect(allowedHrDecisions("UPLOADED")).toEqual([]);
  });

  it("PARSED/SCREENED: ca 4 quyet dinh", () => {
    expect(allowedHrDecisions("PARSED")).toEqual(["SHORTLIST", "INTERVIEW", "REJECT", "HOLD"]);
    expect(allowedHrDecisions("SCREENED")).toEqual(["SHORTLIST", "INTERVIEW", "REJECT", "HOLD"]);
  });

  it("SHORTLISTED: chi INTERVIEW va REJECT", () => {
    expect(allowedHrDecisions("SHORTLISTED")).toEqual(["INTERVIEW", "REJECT"]);
  });

  it("INTERVIEW: chi SHORTLIST va REJECT", () => {
    expect(allowedHrDecisions("INTERVIEW")).toEqual(["SHORTLIST", "REJECT"]);
  });

  it("HOLD: chi SHORTLIST va REJECT", () => {
    expect(allowedHrDecisions("HOLD")).toEqual(["SHORTLIST", "REJECT"]);
  });

  it("REJECTED: khong con quyet dinh nao (trang thai cuoi)", () => {
    expect(allowedHrDecisions("REJECTED")).toEqual([]);
  });

  it("khong decision nao leak sang system status (bat bien P1.1)", () => {
    const all: ApplicationStatus[] = [
      "UPLOADED", "PARSED", "SCREENED", "SHORTLISTED", "INTERVIEW", "REJECTED", "HOLD",
    ];
    for (const from of all) {
      for (const d of allowedHrDecisions(from)) {
        expect(HR_STATUSES.includes(DECISION_TO_STATUS[d])).toBe(true);
        expect(SYSTEM_STATUSES.includes(DECISION_TO_STATUS[d])).toBe(false);
      }
    }
  });
});
