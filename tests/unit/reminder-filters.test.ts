import { describe, expect, it } from "vitest";
import { filterReminderExhibitors, isReminderSendFilter, matchesReminderFilter, selectedReminderRecipients, type ReminderExhibitor, type ReminderStatus } from "@/lib/reminder-filters";

describe("reminder filter", () => {
  it("pending means incomplete or correction required, never complete or inapplicable", () => {
    for (const status of ["not_started", "draft", "changes_requested"] as const) {
      expect(matchesReminderFilter(status, "pending")).toBe(true);
    }
    for (const status of ["submitted", "approved", "pending_review", "not_required", "rejected", "not_applicable", "needs_stall"] as ReminderStatus[]) {
      expect(matchesReminderFilter(status, "pending")).toBe(false);
      expect(isReminderSendFilter(status)).toBe(false);
    }
  });
  it("the individual filters only match their own state", () => {
    expect(matchesReminderFilter("draft", "draft")).toBe(true);
    expect(matchesReminderFilter("not_started", "draft")).toBe(false);
    expect(matchesReminderFilter("submitted", "all")).toBe(true);
    expect(isReminderSendFilter("all")).toBe(false);
  });
});

describe("reminder recipient preview and selection", () => {
  const statuses = { catalogue: "not_started", fascia: "draft", furniture: "not_started", power: "not_started", design: "not_applicable", machinery: "not_required", badges: "submitted", possession: "pending_review" } as const;
  const rows: ReminderExhibitor[] = [
    { id: "a", name: "Alpha", emails: ["alpha@example.com"], hall: "A", stall: "A01", scheme: "indoor_shell", statuses },
    { id: "b", name: "Beta", emails: ["beta@example.com"], hall: "B", stall: "B02", scheme: "indoor_bare", statuses: { ...statuses, fascia: "not_applicable" } },
    { id: "c", name: "Gamma", emails: ["gamma@example.com"], hall: "B", stall: "B03", scheme: "indoor_shell", statuses: { ...statuses, fascia: "not_started" } },
    { id: "d", name: "Delta", emails: ["delta@example.com"], hall: "A", stall: "A02", scheme: "indoor_shell", statuses: { ...statuses, fascia: "submitted" } },
  ];
  it("combines form, status, search, hall and scheme filters", () => {
    expect(filterReminderExhibitors(rows, "fascia", "pending", "", "", "").map((r) => r.id)).toEqual(["a", "c"]);
    expect(filterReminderExhibitors(rows, "fascia", "pending", " GAMMA@ ", "B", "indoor_shell").map((r) => r.id)).toEqual(["c"]);
    expect(filterReminderExhibitors(rows, "fascia", "pending", "B02", "B", "indoor_bare")).toEqual([]);
    expect(filterReminderExhibitors(rows, "fascia", "submitted", "", "", "").map((r) => r.id)).toEqual(["d"]);
    expect(filterReminderExhibitors(rows, "badges", "pending", "", "", "")).toEqual([]);
  });
  it("all matching and explicit selection never include hidden or completed rows", () => {
    const matching = filterReminderExhibitors(rows, "fascia", "pending", "", "", "");
    expect(selectedReminderRecipients(matching, "pending", "all", []).map((r) => r.id)).toEqual(["a", "c"]);
    expect(selectedReminderRecipients(matching, "pending", "selected", ["b", "c", "d"]).map((r) => r.id)).toEqual(["c"]);
    expect(selectedReminderRecipients(matching, "pending", "selected", [])).toEqual([]);
    expect(selectedReminderRecipients(rows, "submitted", "all", [])).toEqual([]);
  });
});
