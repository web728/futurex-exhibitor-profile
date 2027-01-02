import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { recoveryCandidates } from "@/lib/file-recovery";
import type { Actor } from "@/server/actor";

const mocks = vi.hoisted(() => ({
  companies: vi.fn(), companyExists: vi.fn(), stalls: vi.fn(), stall: vi.fn(), submissions: vi.fn(), submission: vi.fn(),
  assets: vi.fn(), asset: vi.fn(), memberships: vi.fn(), membership: vi.fn(), users: vi.fn(), user: vi.fn(), notify: vi.fn(), outboxExists: vi.fn(),
  size: vi.fn(), put: vi.fn(), upload: vi.fn(), updateSubmission: vi.fn(), revision: vi.fn(), notifyAdmins: vi.fn(), notifyDepartment: vi.fn(), enqueue: vi.fn(), kick: vi.fn(), audit: vi.fn(), rate: vi.fn(), unlock: vi.fn(), lock: vi.fn(),
}));
vi.mock("@/server/models", () => ({
  Company: { find: mocks.companies, exists: mocks.companyExists }, Stall: { find: mocks.stalls, findOne: mocks.stall },
  ModuleSubmission: { find: mocks.submissions, findOne: mocks.submission, updateOne: mocks.updateSubmission }, Revision: { create: mocks.revision }, Asset: { find: mocks.assets, findOne: mocks.asset },
  Membership: { find: mocks.memberships, exists: mocks.membership }, User: { find: mocks.users, exists: mocks.user }, Notification: { updateOne: mocks.notify }, Outbox: { exists: mocks.outboxExists },
}));
vi.mock("@/server/storage", () => ({ getStorage: () => ({ size: mocks.size, put: mocks.put }), isMissingStorageObject: (e: { code?: string }) => e.code === "ENOENT" }));
vi.mock("@/server/services/modules", () => ({
  applicability: (module: string, stall: { scheme?: string } | null) => module === "catalogue" || stall?.scheme === "indoor_bare" ? "applicable" : "not_applicable",
  grantUnlock: mocks.unlock, lockState: mocks.lock,
}));
vi.mock("@/server/services/assets", async importOriginal => ({ ...await importOriginal<typeof import("@/server/services/assets")>(), uploadAsset: mocks.upload }));
vi.mock("@/server/services/notify", () => ({ notifyAdmins: mocks.notifyAdmins, notifyDepartment: mocks.notifyDepartment }));
vi.mock("@/server/services/event", () => ({ getConfig: async () => ({}) }));
vi.mock("@/server/audit", () => ({ audit: mocks.audit }));
vi.mock("@/server/security/rate-limit", () => ({ consumeRateLimit: mocks.rate }));
vi.mock("@/server/messaging/outbox", () => ({ enqueue: mocks.enqueue, kickOutbox: mocks.kick }));
import { listRecoveryCompanies, listMyRecovery, sendRecoveryRequests, recoveryRequestStillNeeded, reuploadMissingAsset } from "@/server/services/file-recovery";

const id = () => new Types.ObjectId();
const eventId = id();
const companies = ["Missing", "Valid", "Pending", "Outage"].map(legalName => ({ _id: id(), legalName, accountEmail: legalName + "@example.test" }));
const users = companies.map(c => ({ _id: id(), email: c.accountEmail }));
const memberships = companies.map((c, i) => ({ companyId: c._id, userId: users[i]._id }));
const original = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2]);
const assets = [0,1,3].map(i => ({ _id: id(), companyId: companies[i]._id, eventId, kind: "logo", originalName: `${i}.png`, mime: "image/png", size: original.length, sha256: createHash("sha256").update(original).digest("hex"), storageKey: `event/company/logo/${i}.png` }));
const submissions = assets.map(a => ({ _id: id(), companyId: a.companyId, module: "catalogue", version: 5, revision: 2, submitted: { logoAssetId: String(a._id), description: "saved" }, draft: { logoAssetId: String(a._id), description: "unsaved draft" } }));
const admin: Actor = { userId: String(id()), eventId: String(eventId), companyId: null, email: "admin@example.test", name: "Admin", role: "admin" };
const exhibitor: Actor = { ...admin, userId: String(users[0]._id), companyId: String(companies[0]._id), email: users[0].email, role: "exhibitor" };
const query = <T,>(rows: T) => { const chain = { sort: () => chain, limit: () => chain, lean: async () => rows }; return chain; };
const missing = () => Object.assign(new Error("missing"), { code: "ENOENT" });
const allIds = companies.map(c => String(c._id));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.companies.mockImplementation((q) => query(q._id ? companies.filter(c => q._id.$in.some((x: Types.ObjectId) => x.equals(c._id))) : companies));
  mocks.companyExists.mockResolvedValue(true);
  mocks.stalls.mockReturnValue(query([])); mocks.stall.mockReturnValue(query(null));
  mocks.submissions.mockReturnValue(query(submissions)); mocks.submission.mockReturnValue(query(submissions[0]));
  mocks.assets.mockReturnValue(query(assets)); mocks.asset.mockReturnValue(query(assets[0]));
  mocks.memberships.mockReturnValue(query(memberships)); mocks.membership.mockResolvedValue(true);
  mocks.users.mockReturnValue(query(users)); mocks.user.mockResolvedValue(true);
  mocks.size.mockImplementation(async (key: string) => { if (key.endsWith("0.png")) throw missing(); if (key.endsWith("3.png")) throw new Error("outage"); return original.length; });
  mocks.outboxExists.mockResolvedValue(null); mocks.put.mockResolvedValue(undefined); mocks.upload.mockResolvedValue({ _id: id() }); mocks.updateSubmission.mockResolvedValue({ matchedCount: 1 }); mocks.enqueue.mockResolvedValue(true); mocks.notify.mockResolvedValue({});
  mocks.lock.mockResolvedValue({ locked: true }); mocks.unlock.mockResolvedValue({});
});

describe("missing file recovery", () => {
  it("only requires logo and applicable stall design; absent optional files are not missing", () => {
    expect(recoveryCandidates("catalogue", { logoAssetId: "valid" }, true)).toEqual([{ module: "catalogue", kind: "logo", label: "Company logo", assetId: "valid", pending: false }]);
    expect(recoveryCandidates("design", null, false)).toEqual([]);
    expect(recoveryCandidates("design", null, true)[0]).toMatchObject({ kind: "design_pdf", pending: true });
  });
  it("distinguishes confirmed missing, not submitted, and storage outage", async () => {
    const scan = await listRecoveryCompanies(admin);
    expect(scan.checked).toBe(4);
    expect(scan.rows.map(r => [r.companyName, r.issues.map(i => i.state)])).toEqual([["Missing", ["missing"]], ["Pending", ["not_submitted"]], ["Outage", ["storage_error"]]]);
    expect(scan.storageErrors).toBe(1);
    expect((await listMyRecovery(exhibitor)).rows.map(r => r.companyName)).toEqual(["Missing"]);
    await expect(listRecoveryCompanies(exhibitor)).rejects.toMatchObject({ status: 403 });
  });
  it("rechecks selected recipients; never queues valid, unselected, outage or pending files under missing filter", async () => {
    const result = await sendRecoveryRequests(admin, allIds, "missing");
    expect(result).toMatchObject({ queued: 1, companiesQueued: 1, skipped: 3, storageErrors: 1 });
    expect(mocks.enqueue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: users[0].email, companyId: String(companies[0]._id), template: "file-recovery" }));
    expect(mocks.unlock).toHaveBeenCalledExactlyOnceWith(admin, String(companies[0]._id), "catalogue", expect.any(String), expect.any(Date), { notify: false });
    expect(mocks.kick).toHaveBeenCalledTimes(1);
    expect(mocks.enqueue.mock.calls[0][0].text).toContain("Directory and Marketing");
    expect(mocks.enqueue.mock.calls[0][0].text).not.toContain("0.png");
    await expect(sendRecoveryRequests(exhibitor, allIds, "all")).rejects.toMatchObject({ status: 403 });
  });
  it("queues only the selected pending required form, not optional blank media", async () => {
    const result = await sendRecoveryRequests(admin, allIds, "pending");
    expect(result.queued).toBe(1);
    expect(mocks.enqueue.mock.calls[0][0].to).toBe(users[2].email);
    expect(mocks.enqueue.mock.calls[0][0].text).toContain("Directory and Marketing");
    expect(mocks.enqueue.mock.calls[0][0].text).not.toContain("Company logo");
    expect(mocks.enqueue.mock.calls[0][0].text).not.toContain("Brochure");
  });
  it("permits two intentional reminders on the same day with separate request IDs, while retries reuse the same key", async () => {
    const first = randomUUID(), second = randomUUID();
    await sendRecoveryRequests(admin, [allIds[0]], "missing", first);
    await sendRecoveryRequests(admin, [allIds[0]], "missing", second);
    const a = mocks.enqueue.mock.calls[0][0], b = mocks.enqueue.mock.calls[1][0];
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
    expect(a.idempotencyKey).toContain(first);
    expect(b.idempotencyKey).toContain(second);
    expect(await recoveryRequestStillNeeded(a)).toBe(true);
    expect(await recoveryRequestStillNeeded(b)).toBe(true);
    mocks.enqueue.mockResolvedValueOnce(false);
    expect((await sendRecoveryRequests(admin, [allIds[0]], "missing", second)).duplicates).toBe(1);
    expect(mocks.enqueue.mock.calls[2][0].idempotencyKey).toBe(b.idempotencyKey);
  });
  it("keeps legacy queued messages valid and avoids a second pending message", async () => {
    await sendRecoveryRequests(admin, [allIds[0]], "missing");
    const msg = mocks.enqueue.mock.calls[0][0];
    const parts = msg.idempotencyKey.split(":");
    parts[4] = "2027-01-02";
    expect(await recoveryRequestStillNeeded({ ...msg, idempotencyKey: parts.join(":") })).toBe(true);
    mocks.outboxExists.mockResolvedValueOnce({ _id: id() });
    const result = await sendRecoveryRequests(admin, [allIds[0]], "missing");
    expect(result).toMatchObject({ queued: 0, pending: 1 });
    expect(mocks.enqueue).toHaveBeenCalledTimes(1);
    expect(mocks.kick).toHaveBeenCalledTimes(2);
  });
  it("skips a delayed email when the original was recovered", async () => {
    await sendRecoveryRequests(admin, [allIds[0]], "missing");
    const msg = mocks.enqueue.mock.calls[0][0];
    expect(await recoveryRequestStillNeeded(msg)).toBe(true);
    mocks.size.mockResolvedValue(original.length);
    expect(await recoveryRequestStillNeeded(msg)).toBe(false);
  });
  it("restores only the exact original under the original key, without editing form or approvals", async () => {
    mocks.size.mockRejectedValueOnce(missing()).mockResolvedValueOnce(original.length);
    expect(await reuploadMissingAsset(exhibitor, String(assets[0]._id), original, "other-name.png")).toEqual({ alreadyAvailable: false, reviewRequired: false });
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith(assets[0].storageKey, original, assets[0].mime);
    expect(mocks.audit).toHaveBeenCalledWith(exhibitor, "asset.original_restored", expect.anything(), expect.anything());
  });
  it("accepts different content, name and allowed image type without changing other fields", async () => {
    const changed = Buffer.from([0xff, 0xd8, 0xff, 0x01]);
    const replacement = id();
    mocks.upload.mockResolvedValueOnce({ _id: replacement });
    expect(await reuploadMissingAsset(exhibitor, String(assets[0]._id), changed, "new-logo.jpg")).toEqual({ alreadyAvailable: false, reviewRequired: false });
    expect(mocks.upload).toHaveBeenCalledWith(exhibitor, { kind: "logo", data: changed, filename: "new-logo.jpg", companyId: exhibitor.companyId });
    expect(mocks.updateSubmission).toHaveBeenCalledWith({ _id: submissions[0]._id, version: 5, revision: 2 }, expect.objectContaining({ $set: expect.objectContaining({ submitted: { logoAssetId: String(replacement), description: "saved" }, draft: { logoAssetId: String(replacement), description: "unsaved draft" }, revision: 3 }) }));
    expect(mocks.put).not.toHaveBeenCalled();
    expect(mocks.revision).toHaveBeenCalledWith(expect.objectContaining({ revision: 3, reason: "Missing file re-uploaded" }));
  });
  it("replaces only the affected product photo and leaves an independently edited draft alone", async () => {
    const oldId = String(assets[0]._id), otherId = String(id()), newId = id();
    mocks.asset.mockReturnValueOnce(query({ ...assets[0], kind: "product_photo" }));
    mocks.submission.mockReturnValueOnce(query({ ...submissions[0], submitted: { productPhotoAssetIds: [otherId, oldId] }, draft: { productPhotoAssetIds: [otherId] } }));
    mocks.upload.mockResolvedValueOnce({ _id: newId });
    await reuploadMissingAsset(exhibitor, oldId, Buffer.from([0xff, 0xd8, 0xff, 0x01]), "new-photo.jpg");
    expect(mocks.updateSubmission).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ submitted: { productPhotoAssetIds: [otherId, String(newId)] }, draft: { productPhotoAssetIds: [otherId] } }) }));
  });
  it("does not overwrite an available file or attach a replacement on a stale submission", async () => {
    const changed = Buffer.from([0xff, 0xd8, 0xff, 0x01]);
    mocks.size.mockResolvedValueOnce(original.length);
    expect(await reuploadMissingAsset(exhibitor, String(assets[0]._id), changed, "new.jpg")).toMatchObject({ alreadyAvailable: true });
    expect(mocks.upload).not.toHaveBeenCalled();
    mocks.updateSubmission.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(reuploadMissingAsset(exhibitor, String(assets[0]._id), changed, "new.jpg")).rejects.toMatchObject({ status: 409 });
    expect(mocks.revision).not.toHaveBeenCalled();
  });
  it("returns a changed design to review", async () => {
    mocks.asset.mockReturnValueOnce(query({ ...assets[0], kind: "design_pdf" }));
    mocks.stall.mockReturnValueOnce(query({ scheme: "indoor_bare" }));
    mocks.submission.mockReturnValueOnce(query({ ...submissions[0], submitted: { designPdfAssetId: String(assets[0]._id) }, draft: null }));
    expect(await reuploadMissingAsset(exhibitor, String(assets[0]._id), Buffer.from("%PDF-1.4 test"), "new.pdf")).toMatchObject({ reviewRequired: true });
    expect(mocks.updateSubmission).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ status: "submitted", review: null, technicalReview: null }) }));
    expect(mocks.notifyDepartment).toHaveBeenCalledWith(expect.anything(), "technical", expect.anything());
  });
  it("rejects invalid file types, unrelated asset IDs and cross-company access", async () => {
    await expect(reuploadMissingAsset(exhibitor, String(assets[0]._id), Buffer.from("invalid"), "bad.png")).rejects.toMatchObject({ status: 400 });
    await expect(reuploadMissingAsset(exhibitor, String(assets[0]._id), original, "logo.png", allIds[1])).rejects.toMatchObject({ status: 403 });
    mocks.submission.mockReturnValueOnce(query(null));
    await expect(reuploadMissingAsset(exhibitor, String(assets[0]._id), original, "logo.png")).rejects.toMatchObject({ status: 404 });
    expect(mocks.put).not.toHaveBeenCalled();
  });
});
