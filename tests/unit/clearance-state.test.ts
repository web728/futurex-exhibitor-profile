import { describe, expect, it } from "vitest";
import { clearanceSummary, possessionIsApproved } from "@/lib/clearance-state";
import type { ClearanceDoc } from "@/server/models";

const now = new Date("2026-12-18T12:00:00Z");
const confirmation = { value: true, at: now, by: null, byName: "", note: "" };
const approved = { status: "approved" as const, review: { at: now } };
const clear = { fullPayment: confirmation, bonafideReleased: confirmation, organizerDues: confirmation, contractorDues: { ...confirmation, notApplicable: false }, exitReleased: confirmation } as ClearanceDoc;

describe("clearance status", () => {
  it("shows all cleared independently of form progress", () => {
    expect(clearanceSummary(clear, approved).allCleared).toBe(true);
    const withdrawn = { ...clear, fullPayment: { ...confirmation, value: false } };
    expect(clearanceSummary(withdrawn, approved)).toMatchObject({ allCleared: false, paymentWithdrawn: true, possessionApproved: false, bonafide: false });
  });
  it("does not revive a possession approval after payment is re-confirmed", () => {
    const reinstated = { ...clear, possessionWithdrawnAt: new Date(now.getTime() + 1000) };
    expect(possessionIsApproved(reinstated, approved)).toBe(false);
    expect(possessionIsApproved(reinstated, { status: "approved", review: { at: new Date(now.getTime() + 2000) } })).toBe(true);
  });
  it("does not count exit release when dues are withdrawn", () => {
    expect(clearanceSummary({ ...clear, organizerDues: { ...confirmation, value: false } }, approved).exitReleased).toBe(false);
  });
});
