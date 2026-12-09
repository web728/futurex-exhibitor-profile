import { describe, expect, it } from "vitest";
import { isLiveSyncPath, requestFailureMessage, snapshotDecision } from "@/lib/record-sync";

describe("record synchronization", () => {
  const state = { currentVersion: 4, incomingVersion: 5, changed: true, dirty: false, busy: false };
  it("adopts fresh data only on an idle clean form", () => {
    expect(snapshotDecision(state)).toBe("adopt");
    expect(snapshotDecision({ ...state, incomingVersion: 3 })).toBe("ignore");
    expect(snapshotDecision({ ...state, changed: false })).toBe("ignore");
    expect(snapshotDecision({ ...state, busy: true })).toBe("defer");
    expect(snapshotDecision({ ...state, dirty: true })).toBe("conflict");
    expect(snapshotDecision({ ...state, dirty: true, incomingVersion: 4 })).toBe("defer");
    expect(snapshotDecision({ ...state, incomingVersion: 4 })).toBe("adopt");
  });
  it("limits periodic sync to known pages", () => {
    for (const path of ["/portal", "/portal/machinery", "/portal/furniture", "/portal/badges", "/portal/downloads", "/portal/passes/exit", "/admin/approvals"]) expect(isLiveSyncPath(path)).toBe(true);
    for (const path of ["/login", "/admin/reports", "/admin/settings", "/portal/unknown"]) expect(isLiveSyncPath(path)).toBe(false);
  });
  it("shows useful errors without exposing raw exception details", () => {
    expect(requestFailureMessage(new Error("Unexpected response 404"))).toMatch(/save endpoint/);
    expect(requestFailureMessage(new Error("secret exception details"))).not.toContain("secret exception details");
  });
});
