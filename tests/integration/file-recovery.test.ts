import { describe, expect, it } from "vitest";
import { Asset, EventConfig, ModuleSubmission, Outbox } from "@/server/models";
import { makeAdmin, makeExhibitor, pngBuffer, setupEvent } from "../support/factory";
import { memoryStorage } from "../support/integration-setup";
import { uploadAsset } from "@/server/services/assets";
import { listRecoveryCompanies, recoveryRequestStillNeeded, restoreOriginalAsset, sendRecoveryRequests } from "@/server/services/file-recovery";
import { activeUnlock } from "@/server/services/modules";
import { oid } from "@/server/actor";

describe("missing files recovery with database and storage", () => {
  it("targets only confirmed missing submitted files, handles original restoration without a form revision, and suppresses stale email", async () => {
    await setupEvent();
    const admin = await makeAdmin("admin");
    const missing = await makeExhibitor(admin, { scheme: "indoor_shell" });
    const valid = await makeExhibitor(admin, { scheme: "indoor_shell" });
    const pending = await makeExhibitor(admin, { scheme: "indoor_shell" });
    const bytes = pngBuffer();
    const original = await uploadAsset(missing, { kind: "logo", filename: "logo.png", data: bytes });
    const good = await uploadAsset(valid, { kind: "logo", filename: "good.png", data: bytes });
    for (const [actor, asset] of [[missing, original], [valid, good]] as const) {
      await ModuleSubmission.updateOne({ eventId: oid(admin.eventId), companyId: oid(actor.companyId!), module: "catalogue" }, {
        $set: { submitted: { logoAssetId: String(asset._id) }, draft: { logoAssetId: String(asset._id) }, revision: 1, version: 1, status: "submitted" },
      }, { upsert: true });
    }
    await memoryStorage.delete(original.storageKey);
    await EventConfig.updateOne({ eventId: oid(admin.eventId) }, { $set: { "deadlines.catalogue": new Date(Date.now() - 3600_000) } });
    const before = await ModuleSubmission.findOne({ companyId: oid(missing.companyId!), module: "catalogue" }).lean();
    const scan = await listRecoveryCompanies(admin);
    expect(scan.rows.find(row => row.companyId === missing.companyId)?.issues[0]).toMatchObject({ state: "missing", canRestore: true });
    expect(scan.rows.some(row => row.companyId === valid.companyId)).toBe(false);
    const targets = [missing.companyId!, valid.companyId!, pending.companyId!];
    const result = await sendRecoveryRequests(admin, targets, "missing");
    expect(result).toMatchObject({ queued: 1, companiesQueued: 1, skipped: 2 });
    expect((await sendRecoveryRequests(admin, targets, "missing")).duplicates).toBe(1);
    expect(await activeUnlock(oid(admin.eventId), oid(missing.companyId!), "catalogue")).toBeTruthy();
    expect(await activeUnlock(oid(admin.eventId), oid(valid.companyId!), "catalogue")).toBeNull();
    const message = await Outbox.findOne({ template: "file-recovery" }).lean();
    expect(message?.to).toBe(missing.email);
    expect(await recoveryRequestStillNeeded(message!)).toBe(true);
    await restoreOriginalAsset(missing, String(original._id), bytes);
    expect(await recoveryRequestStillNeeded(message!)).toBe(false);
    expect(await memoryStorage.getBuffer(original.storageKey)).toEqual(bytes);
    expect(await Asset.countDocuments({ _id: original._id })).toBe(1);
    const after = await ModuleSubmission.findOne({ companyId: oid(missing.companyId!), module: "catalogue" }).lean();
    expect(after?.version).toBe(before?.version);
    expect(after?.revision).toBe(before?.revision);
    expect(after?.submitted).toEqual(before?.submitted);
    expect(after?.status).toBe(before?.status);
  });
});
