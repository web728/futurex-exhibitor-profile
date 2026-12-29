import { beforeAll, describe, expect, it } from "vitest";
import { Announcement, Company, ModuleSubmission, Notification, Outbox, Stall } from "@/server/models";
import { listReminderExhibitors, sendModuleReminder } from "@/server/services/announcements";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";

let admin: Actor;
let pending: Actor;
let draft: Actor;
let complete: Actor;
let bare: Actor;
let noStall: Actor;
let changes: Actor;
let cancelled: Actor;

beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin("admin");
  pending = await makeExhibitor(admin, { companyName: "Pending Shell", hall: "A" });
  draft = await makeExhibitor(admin, { companyName: "Draft Shell", hall: "B" });
  complete = await makeExhibitor(admin, { companyName: "Complete Shell" });
  bare = await makeExhibitor(admin, { scheme: "indoor_bare" });
  noStall = await makeExhibitor(admin, { scheme: null });
  changes = await makeExhibitor(admin, { companyName: "Corrections Shell" });
  cancelled = await makeExhibitor(admin);
  await Company.updateOne({ _id: cancelled.companyId! }, { $set: { status: "cancelled" } });
  for (const [actor, status] of [[draft, "draft"], [complete, "submitted"], [changes, "changes_requested"]] as const) {
    await ModuleSubmission.create({ eventId: admin.eventId, companyId: actor.companyId!, module: "fascia", status });
  }
});

describe("form reminder filters", () => {
  it("previews accurate form statuses and excludes cancelled companies", async () => {
    const rows = await listReminderExhibitors(admin);
    const row = (a: Actor) => rows.find((r) => r.id === a.companyId);
    expect(row(pending)?.statuses.fascia).toBe("not_started");
    expect(row(draft)).toMatchObject({ hall: "B", emails: [draft.email], statuses: { fascia: "draft" } });
    expect(row(complete)?.statuses.fascia).toBe("submitted");
    expect(row(bare)?.statuses.fascia).toBe("not_applicable");
    expect(row(noStall)?.statuses.fascia).toBe("needs_stall");
    expect(row(changes)?.statuses.fascia).toBe("changes_requested");
    expect(row(cancelled)).toBeUndefined();
    await expect(listReminderExhibitors(pending)).rejects.toThrow();
  });

  it("queues only selected, eligible exhibitors in the requested status", async () => {
    const ids = [pending, draft, complete, bare, noStall, changes, cancelled].map((a) => a.companyId!);
    const result = await sendModuleReminder(admin, "fascia", { audience: "selected", companyIds: ids, statusFilter: "draft", channels: ["email", "in_app"] });
    expect(result.recipients).toBe(1);
    const emails = await Outbox.find({ template: "reminder" }).lean();
    expect(emails.map((e) => e.to)).toEqual([draft.email]);
    const alerts = await Notification.find({ title: "Reminder: Fascia Name is pending" }).lean();
    expect(alerts.map((e) => String(e.userId))).toEqual([draft.userId]);
    const ann = await Announcement.findOne({ kind: "reminder" }).lean();
    expect(ann?.companyIds.map(String)).toEqual([draft.companyId]);
  });

  it("rechecks status and applicability after preview, never broadens a selection", async () => {
    await ModuleSubmission.create({ eventId: admin.eventId, companyId: pending.companyId!, module: "fascia", status: "submitted" });
    await Stall.updateOne({ companyId: draft.companyId!, eventId: admin.eventId }, { $set: { scheme: "indoor_bare" } });
    const result = await sendModuleReminder(admin, "fascia", { audience: "selected", companyIds: [pending.companyId!, draft.companyId!], statusFilter: "pending", channels: ["email"] });
    expect(result.recipients).toBe(0);
    expect(result.skippedNoLongerMatching).toBe(2);
    expect(await Announcement.countDocuments({ kind: "reminder" })).toBe(1);
    await expect(sendModuleReminder(admin, "fascia", { audience: "selected", companyIds: [], channels: ["email"] })).rejects.toThrow();
    await expect(sendModuleReminder(admin, "fascia", { audience: "selected", companyIds: [changes.companyId!], statusFilter: "approved", channels: ["email"] })).rejects.toThrow();
    await expect(sendModuleReminder(pending, "fascia", { audience: "all", companyIds: [], channels: ["email"] })).rejects.toThrow();
  });
});
