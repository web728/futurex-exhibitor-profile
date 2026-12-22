import { beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { submitBulkEmail } from "@/server/services/bulk-email";
import { AuthToken, EventConfig, Outbox, User } from "@/server/models";
import { extendFormDeadlines } from "@/server/services/config";
import { resendExhibitorEmails } from "@/server/services/accounts";
import { getConfig } from "@/server/services/event";
import { getModuleView, saveDraft } from "@/server/services/modules";
import { toISTLocalInput } from "@/lib/dates";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";

let admin: Actor;
beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin();
});

describe("bulk exhibitor administration", () => {
  it("reopens expired forms for multiple companies while preserving later and unlimited deadlines and drafts", async () => {
    const a = await makeExhibitor(admin);
    const b = await makeExhibitor(admin);
    const future = toISTLocalInput(new Date(Date.now() + 3 * 86400_000));
    const later = new Date(Date.now() + 7 * 86400_000);
    await EventConfig.updateOne({ eventId: admin.eventId }, { $set: { "deadlines.fascia": null, "deadlines.power": later, "deadlines.badges": null } });
    await saveDraft(a, "fascia", { name: "EXISTING DRAFT" }, 0);
    await EventConfig.updateOne({ eventId: admin.eventId }, { $set: { "deadlines.fascia": new Date(Date.now() - 86400_000) } });
    expect((await getModuleView(a, "fascia")).lock.locked).toBe(true);
    expect((await getModuleView(b, "fascia")).lock.locked).toBe(true);
    const cfg = await getConfig(admin.eventId);
    const limited = await makeAdmin("admin");
    await expect(extendFormDeadlines(limited, cfg.version, future)).rejects.toThrow(/super admin/i);
    await expect(extendFormDeadlines(admin, cfg.version, "2020-01-01T12:00")).rejects.toThrow(/future/i);
    expect((await extendFormDeadlines(admin, cfg.version, future)).extended).toBeGreaterThan(0);
    const updated = await getConfig(admin.eventId);
    expect(toISTLocalInput(updated.deadlines.fascia)).toBe(future);
    expect(updated.deadlines.power).toEqual(later);
    expect(updated.deadlines.badges).toBeNull();
    const view = await getModuleView(a, "fascia");
    expect(view.lock.locked).toBe(false);
    expect(view.version).toBeGreaterThan(0);
    expect(view.data.name).toBe("EXISTING DRAFT");
    expect((await getModuleView(b, "fascia")).lock.locked).toBe(false);
    await expect(saveDraft(b, "fascia", { name: "REOPENED" }, 0)).resolves.toBeTruthy();
    await expect(extendFormDeadlines(admin, cfg.version, future)).rejects.toThrow(/changed/i);
  });

  it("queues mail only for selected eligible accounts and never changes an active user's credentials", async () => {
    const invited = await makeExhibitor(admin);
    const active = await makeExhibitor(admin);
    const unselected = await makeExhibitor(admin);
    const disabled = await makeExhibitor(admin);
    await User.updateOne({ _id: invited.userId }, { $set: { status: "invited" } });
    await User.updateOne({ _id: disabled.userId }, { $set: { status: "deactivated" } });
    const before = await User.findById(active.userId).lean();
    const selected = [invited.companyId!, active.companyId!, disabled.companyId!, invited.companyId!];
    await expect(resendExhibitorEmails(active, selected)).rejects.toThrow();
    const result = await resendExhibitorEmails(admin, selected);
    expect(result).toMatchObject({ invited: 1, reminded: 1, failed: [] });
    expect(result.skipped).toHaveLength(1);
    const emails = await Outbox.find({ userId: { $in: [invited.userId, active.userId, disabled.userId, unselected.userId] } }).lean();
    expect(emails.map((m) => m.to).sort()).toEqual([invited.email, active.email].sort());
    expect(emails.find((m) => m.to === invited.email)?.template).toBe("invite");
    expect(emails.find((m) => m.to === active.email)?.template).toBe("exhibitor-login-reminder");
    expect(await AuthToken.countDocuments({ userId: active.userId })).toBe(0);
    const after = await User.findById(active.userId).lean();
    expect(after?.passwordHash).toBe(before?.passwordHash);
    expect(after?.sessionVersion).toBe(before?.sessionVersion);
    const wrongEvent = { ...admin, eventId: new Types.ObjectId().toString() };
    expect(await resendExhibitorEmails(wrongEvent, [unselected.companyId!])).toMatchObject({ invited: 0, reminded: 0 });
    expect(await Outbox.countDocuments({ userId: unselected.userId })).toBe(0);
  });
  it("keeps a durable batch receipt and does not invalidate an invite or duplicate a reminder on retry", async () => {
    const invited = await makeExhibitor(admin);
    const active = await makeExhibitor(admin);
    await User.updateOne({ _id: invited.userId }, { $set: { status: "invited" } });
    const request = { requestId: randomUUID(), ids: [invited.companyId!, active.companyId!] };
    const responses = await Promise.all([submitBulkEmail(admin, request), submitBulkEmail(admin, request)]);
    expect(responses.some(response => response.status === "complete")).toBe(true);
    const receipt = await submitBulkEmail(admin, request);
    expect(receipt).toEqual({ status: "complete", result: { invited: 1, reminded: 1, skipped: [], failed: [] } });
    expect(await Outbox.countDocuments({ userId: { $in: [invited.userId, active.userId] } })).toBe(2);
    expect(await AuthToken.countDocuments({ userId: invited.userId, type: "invite" })).toBe(1);
    expect(await AuthToken.countDocuments({ userId: invited.userId, revokedAt: null })).toBe(1);
  });

});
