import { beforeAll, describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { Clearance, Notification, ModuleSubmission } from "@/server/models";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import { requestPaymentReview, verifyPayment, verifyDesign, paymentQueue, designQueue } from "@/server/services/department";
import { setClearance } from "@/server/services/clearance";
import { reviewModule } from "@/server/services/modules";
import type { Actor } from "@/server/actor";

let admin: Actor;
let accounts: Actor;
let technical: Actor;
beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin();
  accounts = await makeAdmin("accounts");
  technical = await makeAdmin("technical");
});

describe("department approval workflow", () => {
  it("routes a payment claim only to Accounts, verifies it then requires final admin approval", async () => {
    const e = await makeExhibitor(admin);
    const other = await makeExhibitor(admin);
    await requestPaymentReview(e);
    await requestPaymentReview(e);
    const row = await Clearance.findOne({ companyId: e.companyId }).lean();
    expect(row?.paymentReview?.status).toBe("requested");
    expect(row?.fullPayment.value).toBe(false);
    const notices = await Notification.find({ title: "Payment verification requested" }).lean();
    expect(notices.map(n => String(n.userId))).toEqual([accounts.userId]);
    await expect(verifyPayment(technical, e.companyId!, "verified", "")).rejects.toThrow();
    await expect(paymentQueue(technical)).rejects.toThrow();
    await expect(designQueue(accounts)).rejects.toThrow();
    await expect(setClearance(admin, e.companyId!, "fullPayment", true)).rejects.toThrow(/Accounts Team/);
    await verifyPayment(accounts, e.companyId!, "not_received", "Payment not located.");
    await requestPaymentReview(e);
    await verifyPayment(accounts, e.companyId!, "verified", "");
    expect((await Clearance.findOne({ companyId: e.companyId }).lean())?.fullPayment.value).toBe(false);
    await expect(setClearance(accounts, e.companyId!, "fullPayment", true)).rejects.toThrow();
    await setClearance(admin, e.companyId!, "fullPayment", true);
    expect((await Clearance.findOne({ companyId: e.companyId }).lean())?.fullPayment.value).toBe(true);
    expect(await Clearance.exists({ companyId: other.companyId, "fullPayment.value": true })).toBeNull();
    await expect(verifyPayment({ ...accounts, eventId: new Types.ObjectId().toString() }, e.companyId!, "verified", "")).rejects.toThrow();
  });

  it("binds technical approval to the submitted revision and excludes shell exhibitors", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_bare" });
    const shell = await makeExhibitor(admin);
    await ModuleSubmission.create({ eventId: e.eventId, companyId: e.companyId!, module: "design", status: "submitted", revision: 1, version: 1, submitted: { heightFeet: "8" } });
    await expect(verifyDesign(accounts, e.companyId!, 1, 1, "approved", "")).rejects.toThrow();
    await expect(verifyDesign(technical, shell.companyId!, 1, 1, "approved", "")).rejects.toThrow();
    await verifyDesign(technical, e.companyId!, 1, 1, "approved", "");
    const verified = await ModuleSubmission.findOne({ companyId: e.companyId, module: "design" }).lean();
    expect(verified?.status).toBe("submitted");
    expect(verified?.technicalReview?.byName).toBe(technical.name);
    await expect(reviewModule(technical, "design", e.companyId!, "approved", 1, "")).rejects.toThrow();
    await reviewModule(admin, "design", e.companyId!, "approved", 1, "");
    expect((await ModuleSubmission.findById(verified!._id).lean())?.status).toBe("approved");
  });
});
