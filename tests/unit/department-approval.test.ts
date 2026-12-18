import { describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import type { Actor } from "@/server/actor";
const fake = vi.hoisted(() => ({
  company: vi.fn(), clearance: vi.fn(), update: vi.fn(), design: vi.fn(), updateDesign: vi.fn(), stall: vi.fn(),
  notifyAdmins: vi.fn(), notifyDepartment: vi.fn(), notifyCompany: vi.fn(),
}));
vi.mock("@/server/models", () => ({
  Company: { findOne: fake.company }, Clearance: { findOneAndUpdate: fake.clearance, updateOne: fake.update },
  ModuleSubmission: { findOne: fake.design, updateOne: fake.updateDesign }, Stall: { findOne: fake.stall },
}));
vi.mock("@/server/audit", () => ({ audit: vi.fn() }));
vi.mock("@/server/services/notify", () => ({ notifyAdmins: fake.notifyAdmins, notifyDepartment: fake.notifyDepartment, notifyCompany: fake.notifyCompany }));
import { requestPaymentReview, verifyPayment, verifyDesign } from "@/server/services/department";
const eventId = new Types.ObjectId();
const companyId = new Types.ObjectId();
const recordId = new Types.ObjectId();
const actor = (role: Actor["role"]): Actor => ({ role, eventId: String(eventId), companyId: role === "exhibitor" ? String(companyId) : null, userId: String(new Types.ObjectId()), name: role, email: role + "@example.test" });
const lean = (v: unknown) => ({ lean: async () => v });

describe("department checks", () => {
  it("routes a claim to Accounts and keeps final payment separate", async () => {
    fake.company.mockReturnValue(lean({ _id: companyId, eventId, legalName: "Example" }));
    fake.clearance.mockReturnValue(lean({ _id: recordId, version: 2, fullPayment: { value: false } }));
    fake.update.mockResolvedValue({ matchedCount: 1 });
    await requestPaymentReview(actor("exhibitor"));
    expect(fake.notifyDepartment).toHaveBeenCalledWith(eventId, "accounts", expect.any(Object));
    await expect(verifyPayment(actor("technical"), String(companyId), "verified", "")).rejects.toThrow();
    await verifyPayment(actor("accounts"), String(companyId), "verified", "");
    const update = fake.update.mock.calls.at(-1)?.[1];
    expect(update.$set.paymentReview.status).toBe("verified");
    expect(update.$set.fullPayment).toBeUndefined();
    expect(fake.notifyAdmins).toHaveBeenCalledWith(eventId, expect.objectContaining({ link: "/admin/payment-approvals" }));
  });

  it("checks role, stall applicability and revision before technical approval", async () => {
    fake.company.mockReturnValue(lean({ _id: companyId, eventId, legalName: "Example" }));
    fake.stall.mockReturnValue(lean({ scheme: "indoor_bare" }));
    fake.design.mockReturnValue(lean({ _id: recordId, revision: 3, version: 7, submitted: { heightFeet: "8" } }));
    fake.updateDesign.mockResolvedValue({ matchedCount: 1 });
    await expect(verifyDesign(actor("accounts"), String(companyId), 3, 7, "approved", "")).rejects.toThrow();
    await expect(verifyDesign(actor("technical"), String(companyId), 2, 7, "approved", "")).rejects.toThrow();
    await verifyDesign(actor("technical"), String(companyId), 3, 7, "approved", "");
    const [filter, update] = fake.updateDesign.mock.calls.at(-1)!;
    expect(filter).toMatchObject({ revision: 3, version: 7, status: "submitted" });
    expect(update.$set.technicalReview).toMatchObject({ revision: 3, decision: "approved" });
    expect(update.$set.status).toBeUndefined();
  });
});
