import { describe, it, expect, vi, beforeEach } from "vitest";
import { Types } from "mongoose";
import type { Actor } from "@/server/actor";

const db = vi.hoisted(() => ({
  company: vi.fn(), exists: vi.fn(), stall: vi.fn(), clearance: vi.fn(), updateClearance: vi.fn(),
  submission: vi.fn(), updateSubmission: vi.fn(), resetPossession: vi.fn(), exitPass: vi.fn(), revokeExit: vi.fn(), notifyAdmins: vi.fn(), approval: vi.fn(), audit: vi.fn(), notify: vi.fn(),
}));
vi.mock("@/server/models", () => ({
  Company: { findOne: db.company, exists: db.exists }, Stall: { findOne: db.stall },
  Clearance: { findOne: db.clearance, updateOne: db.updateClearance },
  ModuleSubmission: { findOne: db.submission, updateOne: db.updateSubmission, findOneAndUpdate: db.resetPossession },
  Pass: { find: db.exitPass },
  Approval: { create: db.approval }, CatalogueItem: {}, FormUnlock: {}, Revision: {}, Counter: {}, Event: {},
}));
vi.mock("@/server/services/event", () => ({ getConfig: vi.fn().mockResolvedValue({}) }));
vi.mock("@/server/services/assets", () => ({ assertAssetsOwned: vi.fn() }));
vi.mock("@/server/services/passes", () => ({ revokePass: db.revokeExit }));
vi.mock("@/server/audit", () => ({ audit: db.audit }));
vi.mock("@/server/services/notify", () => ({ notifyCompany: db.notify, notifyAdmins: db.notifyAdmins, notifyDepartment: vi.fn() }));

import { setClearance } from "@/server/services/clearance";
import { reviewModule } from "@/server/services/modules";

const eventId = new Types.ObjectId();
const companyId = new Types.ObjectId();
const recordId = new Types.ObjectId();
const actor = (role: Actor["role"]): Actor => ({
  role, eventId: String(eventId), companyId: role === "exhibitor" ? String(companyId) : null,
  userId: String(new Types.ObjectId()), name: role, email: role + "@example.test",
});
const lean = (value: unknown) => {
  const query = { lean: async () => value, select: () => query };
  return query;
};

beforeEach(() => {
  vi.clearAllMocks();
  db.exists.mockResolvedValue(true);
  db.company.mockReturnValue(lean({ status: "active" }));
  db.stall.mockReturnValue(lean({ scheme: "indoor_bare" }));
  db.clearance.mockReturnValue(lean({ _id: recordId, version: 2, fullPayment: { value: false } }));
  db.submission.mockReturnValue(lean({ _id: recordId, version: 2, revision: 1, submitted: { heightFeet: "8" }, status: "submitted" }));
  db.updateClearance.mockResolvedValue({ matchedCount: 1 });
  db.updateSubmission.mockResolvedValue({ matchedCount: 1 });
  db.resetPossession.mockReturnValue(lean(null));
  db.exitPass.mockReturnValue(lean([]));
});

describe("direct admin approvals", () => {
  it.each(["admin", "super_admin"] as const)("%s can independently approve payment and a submitted design", async (role) => {
    const admin = actor(role);
    await setClearance(admin, String(companyId), "fullPayment", true);
    expect(db.updateClearance).toHaveBeenCalledWith({ _id: recordId, version: 2 }, expect.objectContaining({
      $set: expect.objectContaining({ "fullPayment.value": true, "fullPayment.byName": role }),
    }));
    expect(db.updateClearance.mock.calls[0][1].$set.paymentReview).toBeUndefined();
    expect(db.audit).toHaveBeenCalledWith(admin, "clearance.fullPayment.set", expect.anything(), expect.objectContaining({ approvalPath: "direct_admin" }));
    await reviewModule(admin, "design", String(companyId), "approved", 1, "");
    expect(db.updateSubmission).toHaveBeenCalledWith({ _id: recordId, version: 2, revision: 1 }, expect.objectContaining({
      $set: expect.objectContaining({ status: "approved", review: expect.objectContaining({ byName: role }) }),
    }));
    expect(db.updateSubmission.mock.calls[0][1].$set.technicalReview).toBeUndefined();
    expect(db.audit).toHaveBeenCalledWith(admin, "module.approved", expect.anything(), expect.objectContaining({ approvalPath: "direct_admin" }));
  });

  it.each(["exhibitor", "accounts", "technical"] as const)("does not grant final approval privileges to %s", async (role) => {
    await expect(setClearance(actor(role), String(companyId), "fullPayment", true)).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewModule(actor(role), "design", String(companyId), "approved", 1, "")).rejects.toMatchObject({ code: "forbidden" });
    expect(db.updateClearance).not.toHaveBeenCalled();
    expect(db.updateSubmission).not.toHaveBeenCalled();
  });

  it("still checks submission existence, applicability and revision before design approval", async () => {
    const admin = actor("admin");
    await expect(reviewModule(admin, "design", String(companyId), "approved", 2, "")).rejects.toMatchObject({ code: "conflict" });
    db.stall.mockReturnValue(lean({ scheme: "indoor_shell" }));
    await expect(reviewModule(admin, "design", String(companyId), "approved", 1, "")).rejects.toMatchObject({ code: "forbidden" });
    db.submission.mockReturnValue(lean(null));
    await expect(reviewModule(admin, "design", String(companyId), "approved", 1, "")).rejects.toThrow(/no submission/);
    expect(db.updateSubmission).not.toHaveBeenCalled();
  });

  it("keeps the payment and design requirements for bare stall possession", async () => {
    const admin = actor("admin");
    await expect(reviewModule(admin, "possession", String(companyId), "approved", 1, "")).rejects.toThrow(/full payment/);
    db.clearance.mockReturnValue(lean({ fullPayment: { value: true } }));
    await expect(reviewModule(admin, "possession", String(companyId), "approved", 1, "")).rejects.toThrow(/design must be approved/);
    expect(db.updateSubmission).not.toHaveBeenCalled();
    db.submission.mockReturnValueOnce(lean({ _id: recordId, version: 2, revision: 1, submitted: { representativeName: "Test" }, status: "submitted" })).mockReturnValueOnce(lean({ status: "approved" }));
    await reviewModule(admin, "possession", String(companyId), "approved", 1, "");
    expect(db.updateSubmission).toHaveBeenCalled();
  });
});

describe("withdrawal correction", () => {
  it("withdraws payment and dependent certificate, keeps submission data and notifies only the company", async () => {
    const admin = actor("admin");
    db.clearance.mockReturnValue(lean({ _id: recordId, version: 2, fullPayment: { value: true }, bonafideReleased: { value: true } }));
    db.resetPossession.mockReturnValue(lean({ _id: recordId, revision: 1 }));
    await setClearance(admin, String(companyId), "fullPayment", false, "Approved by mistake");
    const update = db.updateClearance.mock.calls[0][1].$set;
    expect(update).toMatchObject({ "fullPayment.value": false, "bonafideReleased.value": false, paymentReview: null, possessionWithdrawnAt: expect.any(Date) });
    expect(db.resetPossession).toHaveBeenCalledWith(expect.objectContaining({ companyId, module: "possession", status: "approved" }), { $set: { status: "submitted", review: null }, $inc: { version: 1 } }, { returnDocument: "before" });
    expect(db.notify).toHaveBeenCalledWith(eventId, companyId, expect.objectContaining({ title: "Exhibitor Payment Clearance Withdrawn", body: expect.stringContaining("Approved by mistake") }));
    expect(db.notifyAdmins).toHaveBeenCalledWith(eventId, expect.objectContaining({ email: false, companyId }));
  });
  it("withdraws dependent exit release and revokes every approved exit pass", async () => {
    const admin = actor("admin");
    db.clearance.mockReturnValue(lean({ _id: recordId, version: 2, organizerDues: { value: true }, exitReleased: { value: true } }));
    const secondId = new Types.ObjectId();
    db.exitPass.mockReturnValue(lean([{ _id: recordId, passNumber: "EX-1" }, { _id: secondId, passNumber: "EX-2" }]));
    await setClearance(admin, String(companyId), "organizerDues", false, "Dues pending");
    expect(db.updateClearance.mock.calls[0][1].$set).toMatchObject({ "organizerDues.value": false, "exitReleased.value": false });
    expect(db.revokeExit).toHaveBeenCalledWith(admin, String(recordId), "Dues pending");
    expect(db.revokeExit).toHaveBeenCalledWith(admin, String(secondId), "Dues pending");
    expect(db.revokeExit).toHaveBeenCalledTimes(2);
  });
  it("can send a correction for a previously withdrawn payment but not for an approved one", async () => {
    const admin = actor("admin");
    db.clearance.mockReturnValue(lean({ _id: recordId, version: 2, fullPayment: { value: true, at: new Date() } }));
    await expect(setClearance(admin, String(companyId), "fullPayment", false, "", false, true)).rejects.toThrow(/previously withdrawn/);
    db.clearance.mockReturnValue(lean({ _id: recordId, version: 2, fullPayment: { value: false, at: new Date() } }));
    await setClearance(admin, String(companyId), "fullPayment", false, "Correction", false, true);
    expect(db.notify).toHaveBeenCalledWith(eventId, companyId, expect.objectContaining({ title: "Exhibitor Payment Clearance Withdrawn" }));
  });
});
