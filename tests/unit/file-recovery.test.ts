import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { createHash } from "node:crypto";
import { recoveryCandidates } from "@/lib/file-recovery";
import type { Actor } from "@/server/actor";

const mocks = vi.hoisted(() => ({
  companies: vi.fn(), companyExists: vi.fn(), stalls: vi.fn(), stall: vi.fn(), submissions: vi.fn(), submission: vi.fn(),
  assets: vi.fn(), asset: vi.fn(), memberships: vi.fn(), membership: vi.fn(), users: vi.fn(), user: vi.fn(), notify: vi.fn(),
  size: vi.fn(), put: vi.fn(), enqueue: vi.fn(), kick: vi.fn(), audit: vi.fn(), rate: vi.fn(), unlock: vi.fn(), lock: vi.fn(),
}));
vi.mock("@/server/models", () => ({
  Company: { find: mocks.companies, exists: mocks.companyExists }, Stall: { find: mocks.stalls, findOne: mocks.stall },
  ModuleSubmission: { find: mocks.submissions, findOne: mocks.submission }, Asset: { find: mocks.assets, findOne: mocks.asset },
  Membership: { find: mocks.memberships, exists: mocks.membership }, User: { find: mocks.users, exists: mocks.user }, Notification: { updateOne: mocks.notify },
}));
vi.mock("@/server/storage", () => ({ getStorage: () => ({ size: mocks.size, put: mocks.put }), isMissingStorageObject: (e: { code?: string }) => e.code === "ENOENT" }));
vi.mock("@/server/services/modules", () => ({
  applicability: (module: string, stall: { scheme?: string } | null) => module === "catalogue" || stall?.scheme === "indoor_bare" ? "applicable" : "not_applicable",
  grantUnlock: mocks.unlock, lockState: mocks.lock,
}));
vi.mock("@/server/services/event", () => ({ getConfig: async () => ({}) }));
vi.mock("@/server/audit", () => ({ audit: mocks.audit }));
vi.mock("@/server/security/rate-limit", () => ({ consumeRateLimit: mocks.rate }));
vi.mock("@/server/messaging/outbox", () => ({ enqueue: mocks.enqueue, kickOutbox: mocks.kick }));
import { listRecoveryCompanies, listMyRecovery, sendRecoveryRequests, recoveryRequestStillNeeded, restoreOriginalAsset } from "@/server/services/file-recovery";

const id = () => new Types.ObjectId();
const eventId = id();
const companies = ["Missing", "Valid", "Pending", "Outage"].map(legalName => ({ _id: id(), legalName, accountEmail: legalName + "@example.test" }));
const users = companies.map(c => ({ _id: id(), email: c.accountEmail }));
const memberships = companies.map((c, i) => ({ companyId: c._id, userId: users[i]._id }));
const original = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2]);
const assets = [0,1,3].map(i => ({ _id: id(), companyId: companies[i]._id, eventId, kind: "logo", originalName: `${i}.png`, mime: "image/png", size: original.length, sha256: createHash("sha256").update(original).digest("hex"), storageKey: `event/company/logo/${i}.png` }));
const submissions = assets.map(a => ({ companyId: a.companyId, module: "catalogue", submitted: { logoAssetId: String(a._id) } }));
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
  mocks.put.mockResolvedValue(undefined); mocks.enqueue.mockResolvedValue(true); mocks.notify.mockResolvedValue({});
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
    await expect(sendRecoveryRequests(exhibitor, allIds, "all")).rejects.toMatchObject({ status: 403 });
  });
  it("queues only the selected pending required form, not optional blank media", async () => {
    const result = await sendRecoveryRequests(admin, allIds, "pending");
    expect(result.queued).toBe(1);
    expect(mocks.enqueue.mock.calls[0][0].to).toBe(users[2].email);
    expect(mocks.enqueue.mock.calls[0][0].text).toContain("Company logo");
    expect(mocks.enqueue.mock.calls[0][0].text).not.toContain("Brochure");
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
    expect(await restoreOriginalAsset(exhibitor, String(assets[0]._id), original)).toEqual({ alreadyAvailable: false });
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith(assets[0].storageKey, original, assets[0].mime);
    expect(mocks.audit).toHaveBeenCalledWith(exhibitor, "asset.original_restored", expect.anything(), expect.anything());
  });
  it("rejects revised bytes, unrelated asset IDs and cross-company access", async () => {
    const changed = Buffer.from(original); changed[9] = 3;
    await expect(restoreOriginalAsset(exhibitor, String(assets[0]._id), changed)).rejects.toMatchObject({ status: 400 });
    await expect(restoreOriginalAsset(exhibitor, String(assets[0]._id), original, allIds[1])).rejects.toMatchObject({ status: 403 });
    mocks.submission.mockReturnValueOnce(query(null));
    await expect(restoreOriginalAsset(exhibitor, String(assets[0]._id), original)).rejects.toMatchObject({ status: 404 });
    expect(mocks.put).not.toHaveBeenCalled();
  });
});
