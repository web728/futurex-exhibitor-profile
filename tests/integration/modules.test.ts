import { verifyDesign, verifyPayment, requestPaymentReview } from "@/server/services/department";
import { beforeAll, describe, expect, it } from "vitest";
import { Company, CatalogueItem, EventConfig, ModuleSubmission, Notification, Revision, AuditEvent } from "@/server/models";
import {
  adminEditModule,
  getModuleView,
  grantUnlock,
  markNotRequired,
  reviewModule,
  revokeUnlock,
  saveDraft,
  submitModule,
} from "@/server/services/modules";
import { saveStall, setStallAdminFields, updateProfile } from "@/server/services/profile";
import { uploadAsset } from "@/server/services/assets";
import { getStorage } from "@/server/storage";
import { setClearance } from "@/server/services/clearance";
import { updateRates } from "@/server/services/config";
import { getConfig } from "@/server/services/event";
import { makeAdmin, makeExhibitor, pdfBuffer, pngBuffer, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";
import { MODULE_KEYS } from "@/lib/constants";
import type { FurnitureTotals, PowerTotals } from "@/lib/calc";

let admin: Actor;

beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin("super_admin");
  // This suite exercises form behavior independently of the real exhibition dates.
  await EventConfig.updateOne({ eventId: admin.eventId }, { $set: Object.fromEntries(MODULE_KEYS.map(key => [`deadlines.${key}`, new Date(Date.now() + 86400_000)])) });
});

async function itemId(name: string) {
  const it = await CatalogueItem.findOne({ name }).lean();
  return it!._id.toString();
}

async function save<K extends Parameters<typeof saveDraft>[1]>(actor: Actor, module: K, data: unknown) {
  const v = await getModuleView(actor, module);
  return saveDraft(actor, module, data, v.version);
}
async function submit(actor: Actor, module: Parameters<typeof submitModule>[1]) {
  const v = await getModuleView(actor, module);
  return submitModule(actor, module, v.version);
}

describe("profile reuse & applicability", () => {
  it("fascia applies only to shell, design only to bare; missing stall blocks both", async () => {
    const noStall = await makeExhibitor(admin, { scheme: null });
    expect((await getModuleView(noStall, "fascia")).applicability).toBe("needs_stall");
    expect((await getModuleView(noStall, "design")).applicability).toBe("needs_stall");
    expect((await getModuleView(noStall, "furniture")).applicability).toBe("applicable");
    await expect(saveDraft(noStall, "fascia", { name: "X" }, 0)).rejects.toThrow(/stall details/);

    const shell = await makeExhibitor(admin, { scheme: "indoor_shell" });
    expect((await getModuleView(shell, "fascia")).applicability).toBe("applicable");
    expect((await getModuleView(shell, "design")).applicability).toBe("not_applicable");
    await expect(saveDraft(shell, "design", {}, 0)).rejects.toThrow(/does not apply/);

    const bare = await makeExhibitor(admin, { scheme: "outdoor_bare" });
    expect((await getModuleView(bare, "fascia")).applicability).toBe("not_applicable");
    expect((await getModuleView(bare, "design")).applicability).toBe("applicable");
  });

  it("profile is entered once with optimistic concurrency", async () => {
    const e = await makeExhibitor(admin);
    const input = {
      legalName: "Reuse Mining Pvt Ltd",
      displayName: "Reuse Mining",
      address: { line1: "Plot 1", line2: "", city: "Bhubaneswar", state: "Odisha", postalCode: "751001" },
      country: "India",
      website: "reuse.example.com",
      contact: { name: "R. Das", designation: "Manager", phone: "+91 98100 00000", email: "r@example.com" },
      gstin: "21ABCDE1234F1Z5",
      iec: "",
      billingSameAsAddress: true,
    };
    const r = await updateProfile(e, { ...input, expectedVersion: 1 });
    await expect(updateProfile(e, { ...input, expectedVersion: 1 })).rejects.toMatchObject({ code: "conflict" });
    await expect(updateProfile(e, { ...input, gstin: "BAD", expectedVersion: r.version })).rejects.toMatchObject({ code: "validation" });
  });

  it("stall change flags affected submissions and keeps history; exhibitor cannot edit after admin confirmation", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell", area: 12 });
    await save(e, "fascia", { name: "FLAG TEST" });
    await submit(e, "fascia");
    await save(e, "badges", { persons: [{ name: "A", designation: "x" }, { name: "B", designation: "y" }, { name: "C", designation: "z" }] });
    await submit(e, "badges");
    // admin-created stalls are confirmed → exhibitor locked out
    await expect(saveStall(e, { stallNumber: "Q1", hall: "A", areaSqm: 12, scheme: "indoor_bare" })).rejects.toThrow(/confirmed/);
    await saveStall(admin, { companyId: e.companyId!, stallNumber: "Q1", hall: "A", areaSqm: 9, scheme: "indoor_bare" });
    const fascia = await ModuleSubmission.findOne({ companyId: e.companyId, module: "fascia" }).lean();
    expect(fascia!.flags.map((f) => f.code)).toContain("applicability_changed");
    expect(fascia!.submitted).toBeTruthy(); // history retained
    expect((await getModuleView(e, "fascia")).applicability).toBe("not_applicable");
    const badges = await ModuleSubmission.findOne({ companyId: e.companyId, module: "badges" }).lean();
    expect(badges!.flags.map((f) => f.code)).toContain("over_badge_cap");
  });
});

describe("fascia", () => {
  it("accepts 60 non-space characters and rejects 61", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell" });
    const sixty = "abcdefghij klmnopqrst uvwxyz1234 ".repeat(2).trim();
    expect(sixty.replace(/\s/g, "")).toHaveLength(60);
    await save(e, "fascia", { name: sixty });
    await submit(e, "fascia");
    const v = await getModuleView(e, "fascia");
    expect(v.status).toBe("submitted");
    expect(v.submitted?.name).toBe(sixty);
    await save(e, "fascia", { name: sixty + "5" });
    await expect(submit(e, "fascia")).rejects.toMatchObject({ code: "validation" });
  });
});

describe("furniture & power totals", () => {
  it("uses independent USD rates and preserves the currency snapshot", async () => {
    const e = await makeExhibitor(admin);
    await Company.updateOne({ _id: e.companyId }, { $set: { country: "Germany" } });
    const chair = await itemId("Black Leather Chair");
    await save(e, "furniture", { lines: [{ itemId: chair, qty: 2 }] });
    await expect(submit(e, "furniture")).rejects.toMatchObject({ code: "validation" });
    await CatalogueItem.updateOne({ _id: chair }, { $set: { unitPriceCents: 1500 } });
    try {
      await submit(e, "furniture");
      expect((await getModuleView(e, "furniture")).totals).toMatchObject({ currency: "USD", subtotalPaise: 3000, gstPaise: 540, totalPaise: 3540 });
      await CatalogueItem.updateOne({ _id: chair }, { $set: { unitPriceCents: 2500 } });
      expect((await getModuleView(e, "furniture")).totals).toMatchObject({ currency: "USD", totalPaise: 3540 });
    } finally {
      await CatalogueItem.updateOne({ _id: chair }, { $unset: { unitPriceCents: 1 } });
    }
  });

  it("2 chairs + glass table: subtotal 4100, GST 738, total 4838", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_bare" });
    await save(e, "furniture", { lines: [{ itemId: await itemId("Black Leather Chair"), qty: 2 }, { itemId: await itemId("Glass Round Table"), qty: 1 }] });
    await submit(e, "furniture");
    const t = (await getModuleView(e, "furniture")).totals as unknown as FurnitureTotals;
    expect([t.subtotalPaise, t.gstPaise, t.totalPaise]).toEqual([410000, 73800, 483800]);
  });

  it("zero-quantity catalogue lines in a draft do not count as unsubmitted changes", async () => {
    const e = await makeExhibitor(admin);
    const chair = await itemId("Black Leather Chair");
    const shelf = await itemId("Shelf");
    await save(e, "furniture", { lines: [{ itemId: chair, qty: 2 }] });
    await submit(e, "furniture");
    await save(e, "furniture", { lines: [{ itemId: shelf, qty: 0 }, { itemId: chair, qty: 2 }] });
    expect((await getModuleView(e, "furniture")).hasUnsubmittedChanges).toBe(false);
    await save(e, "furniture", { lines: [{ itemId: shelf, qty: 1 }, { itemId: chair, qty: 2 }] });
    expect((await getModuleView(e, "furniture")).hasUnsubmittedChanges).toBe(true);
  });

  it("power 1 + 7 kW single phase: 24000 + 4320 = 28320, no day multiplier; snapshot survives rate change", async () => {
    const e = await makeExhibitor(admin);
    await save(e, "power", { single: { buildupKw: "1", showKw: "7" }, three: { buildupKw: "", showKw: "" } });
    await submit(e, "power");
    const t = (await getModuleView(e, "power")).totals as unknown as PowerTotals;
    expect([t.subtotalPaise, t.gstPaise, t.totalPaise]).toEqual([2400000, 432000, 2832000]);
    const cfg = await getConfig(admin.eventId);
    await updateRates(admin, cfg.version, { gstPercent: "18", singlePhase: "3500", threePhase: "4000", deposit: "25000", indoorMaxHeightFeet: "10", maxLimitedAdmins: "10" });
    const after = (await getModuleView(e, "power")).totals as unknown as PowerTotals;
    expect(after.totalPaise).toBe(2832000); // snapshot unchanged
    const rev1 = await Revision.findOne({ companyId: e.companyId, module: "power", revision: 1 }).lean();
    expect((rev1!.totals as unknown as PowerTotals).single.ratePaisePerKw).toBe(300000);
    // restore
    const cfg2 = await getConfig(admin.eventId);
    await updateRates(admin, cfg2.version, { gstPercent: "18", singlePhase: "3000", threePhase: "4000", deposit: "25000", indoorMaxHeightFeet: "10", maxLimitedAdmins: "10" });
  });

  it("mixed phases with decimals", async () => {
    const e = await makeExhibitor(admin);
    await save(e, "power", { single: { buildupKw: "2.5", showKw: "1.25" }, three: { buildupKw: "4", showKw: "6.5" } });
    await submit(e, "power");
    const t = (await getModuleView(e, "power")).totals as unknown as PowerTotals;
    expect(t.totalPaise).toBe(6283500);
    await expect(save(e, "power", { single: { buildupKw: "1.234", showKw: "" } })).rejects.toMatchObject({ code: "validation" });
  });

  it("Not Required is exclusive and revisions alert all admins", async () => {
    const e = await makeExhibitor(admin);
    await expect(submit(e, "furniture").catch((x) => Promise.reject(x))).rejects.toThrow();
    await save(e, "furniture", { lines: [] });
    await expect(submit(e, "furniture")).rejects.toMatchObject({ code: "validation" });
    let v = await getModuleView(e, "furniture");
    await markNotRequired(e, "furniture", v.version);
    v = await getModuleView(e, "furniture");
    expect(v.status).toBe("not_required");
    expect(v.data.lines).toEqual([]);
    // switching to an order creates revision 2 and alerts admins
    await saveDraft(e, "furniture", { lines: [{ itemId: await itemId("Shelf"), qty: 1 }] }, v.version);
    await submit(e, "furniture");
    v = await getModuleView(e, "furniture");
    expect(v.status).toBe("submitted");
    expect(v.revision).toBe(2);
    const sub = await ModuleSubmission.findOne({ companyId: e.companyId, module: "furniture" }).lean();
    const adminNote = await Notification.findOne({ userId: admin.userId, idempotencyKey: `module-submitted:${sub!._id}:2:${admin.userId}` }).lean();
    expect(adminNote?.title).toMatch(/Revised/);
    // A third exhibitor submission is blocked through every write path.
    expect(v.furnitureSubmissionsRemaining).toBe(0);
    await expect(markNotRequired(e, "furniture", v.version)).rejects.toMatchObject({ code: "locked" });
    await expect(saveDraft(e, "furniture", { lines: [] }, v.version)).rejects.toMatchObject({ code: "locked" });
    await expect(submitModule(e, "furniture", v.version)).rejects.toMatchObject({ code: "locked" });
    expect(await Revision.countDocuments({ companyId: e.companyId, module: "furniture" })).toBe(2);
    expect((await getModuleView(e, "furniture")).status).toBe("submitted");
  });

  it("allows one furniture revision even with organizer edits and honors existing revision history", async () => {
    const e = await makeExhibitor(admin);
    const id = await itemId("Black Leather Chair");
    const lines = (qty: number) => ({ lines: [{ itemId: id, qty }] });
    await save(e, "furniture", lines(1));
    await submit(e, "furniture");
    let v = await getModuleView(e, "furniture");
    expect(v.furnitureSubmissionsRemaining).toBe(1);
    await adminEditModule(admin, "furniture", e.companyId!, lines(2), v.version, "Organizer correction");
    // Simulate a pre-update company with a legacy snapshot.
    await ModuleSubmission.updateOne({ companyId: e.companyId, module: "furniture" }, { $unset: { furnitureExhibitorSubmissions: 1 } });
    v = await getModuleView(e, "furniture");
    expect(v.furnitureSubmissionsRemaining).toBe(1);
    await markNotRequired(e, "furniture", v.version);
    v = await getModuleView(e, "furniture");
    expect(v.furnitureSubmissionsRemaining).toBe(0);
    expect(v.status).toBe("not_required");
    expect(v.data.lines).toEqual([]);
    await adminEditModule(admin, "furniture", e.companyId!, lines(3), v.version, "Final correction");
    v = await getModuleView(e, "furniture");
    expect(v.furnitureSubmissionsRemaining).toBe(0);
    expect(v.data.lines[0].qty).toBe(3);
    await expect(saveDraft(e, "furniture", lines(4), v.version)).rejects.toMatchObject({ code: "locked" });
  });

  it("admin edit records reason, bypasses deadline and alerts the exhibitor", async () => {
    const e = await makeExhibitor(admin);
    const v = await getModuleView(admin, "power", e.companyId);
    await expect(adminEditModule(admin, "power", e.companyId!, { single: { buildupKw: "2", showKw: "" } }, v.version, "")).rejects.toThrow();
    await adminEditModule(admin, "power", e.companyId!, { single: { buildupKw: "2", showKw: "" } }, v.version, "Phone request");
    const rev = await Revision.findOne({ companyId: e.companyId, module: "power" }).lean();
    expect(rev).toMatchObject({ action: "admin_edit", reason: "Phone request", actorRole: "super_admin" });
    expect(await Notification.countDocuments({ userId: e.userId, title: /updated by the organizer/ })).toBe(1);
    expect(await AuditEvent.countDocuments({ action: "module.admin_edit", companyId: e.companyId })).toBe(1);
  });
});

describe("deadlines and unlocks", () => {
  it("locks after deadline even if never submitted; individual unlock with expiry", async () => {
    const e = await makeExhibitor(admin);
    await EventConfig.updateOne({ eventId: admin.eventId }, { $set: { "deadlines.machinery": new Date(Date.now() - 60_000) } });
    const v = await getModuleView(e, "machinery");
    expect(v.lock.locked).toBe(true);
    expect(v.overdue).toBe(true);
    await expect(saveDraft(e, "machinery", { items: [] }, v.version)).rejects.toMatchObject({ code: "locked" });
    await expect(markNotRequired(e, "machinery", v.version)).rejects.toMatchObject({ code: "locked" });
    await expect(grantUnlock(admin, e.companyId!, "machinery", "", new Date(Date.now() + 3600_000))).rejects.toThrow();
    const unlock = await grantUnlock(admin, e.companyId!, "machinery", "Late arrival of specs", new Date(Date.now() + 3600_000));
    const v2 = await getModuleView(e, "machinery");
    expect(v2.lock.locked).toBe(false);
    await markNotRequired(e, "machinery", v2.version);
    await revokeUnlock(admin, unlock._id.toString());
    expect((await getModuleView(e, "machinery")).lock.locked).toBe(true);
    // expired unlock does not count
    await grantUnlock(admin, e.companyId!, "machinery", "short", new Date(Date.now() + 1500));
    await new Promise((r) => setTimeout(r, 1700));
    expect((await getModuleView(e, "machinery")).lock.locked).toBe(true);
    await EventConfig.updateOne({ eventId: admin.eventId }, { $set: { "deadlines.machinery": null } });
    expect((await getModuleView(e, "machinery")).lock.locked).toBe(false);
  });
});

describe("bare design approval", () => {
  it("rejects PDF >= 5 MB, requires declaration bound to terms version, and a revision resets approval", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_bare" });
    await expect(uploadAsset(e, { kind: "design_pdf", filename: "big.pdf", data: pdfBuffer(5 * 1024 * 1024) })).rejects.toThrow(/strictly under 5 MB/);
    const okPdf = await uploadAsset(e, { kind: "design_pdf", filename: "stand.pdf", data: pdfBuffer(5 * 1024 * 1024 - 1) });
    const cfg = await getConfig(admin.eventId);
    const base = { fabricatorType: "self", designPdfAssetId: okPdf._id.toString(), heightFeet: "10", notes: "", declarationAccepted: true, declarationTermsVersion: "stale" };
    await save(e, "design", base);
    // stale terms version → acceptance dropped by server
    expect((await getModuleView(e, "design")).data.declarationAccepted).toBe(false);
    await expect(submit(e, "design")).rejects.toMatchObject({ code: "validation" });
    await save(e, "design", { ...base, heightFeet: "11", declarationTermsVersion: cfg.terms.design.version });
    await expect(submit(e, "design")).rejects.toMatchObject({ code: "validation" }); // > 10 ft indoor
    await save(e, "design", { ...base, declarationTermsVersion: cfg.terms.design.version });
    await submit(e, "design");
    let v = await getModuleView(e, "design");
    expect(v.status).toBe("submitted");
    expect(v.requiresApproval).toBe(true);
    const sub = await ModuleSubmission.findOne({ companyId: e.companyId, module: "design" }).lean();
    expect((sub!.submitted as { declaration: { termsVersion: string; userEmail: string } }).declaration).toMatchObject({ termsVersion: cfg.terms.design.version, userEmail: e.email });

    await expect(reviewModule(admin, "design", e.companyId!, "rejected", 1, "")).rejects.toThrow();
    await expect(reviewModule(admin, "design", e.companyId!, "approved", 2, "")).rejects.toMatchObject({ code: "conflict" });
    const tech = await makeAdmin("technical");
    await expect(verifyDesign(admin, e.companyId!, 1, v.version, "approved", "")).rejects.toThrow();
    await verifyDesign(tech, e.companyId!, 1, v.version, "approved", "");
    await reviewModule(admin, "design", e.companyId!, "approved", 1, "");
    v = await getModuleView(e, "design");
    expect(v.status).toBe("approved");

    await saveDraft(e, "design", { ...base, heightFeet: "9.5", declarationTermsVersion: cfg.terms.design.version }, v.version);
    await submit(e, "design");
    v = await getModuleView(e, "design");
    expect(v.status).toBe("submitted"); // approval reset
    expect(v.review).toBeNull();
    expect(v.revision).toBe(2);
    expect(v.technicalVerified).toBe(false);
    await reviewModule(admin, "design", e.companyId!, "approved", 2, "Reviewed directly");
    expect((await getModuleView(e, "design")).status).toBe("approved");
  });

  it("possession authorisation requires full payment and approved design for bare stalls", async () => {
    const e = await makeExhibitor(admin, { scheme: "outdoor_bare" });
    await save(e, "possession", { representativeName: "S. Rao", designation: "Site lead", phone: "+91 90000 11111", email: "" });
    await submit(e, "possession");
    await expect(reviewModule(admin, "possession", e.companyId!, "approved", 1, "")).rejects.toThrow(/full payment/);
    await requestPaymentReview(e);
    const accountant = await makeAdmin("accounts");
    await verifyPayment(accountant, e.companyId!, "verified", "");
    await setClearance(admin, e.companyId!, "fullPayment", true, "Bank transfer ref checked");
    await expect(reviewModule(admin, "possession", e.companyId!, "approved", 1, "")).rejects.toThrow(/design must be approved/);
  });
});

describe("badges", () => {
  it("adds three more slots to a submitted two-badge form and lets the exhibitor submit five", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell", area: 9 });
    const persons = Array.from({ length: 5 }, (_, i) => ({ name: `Badge ${i + 1}`, designation: "Engineer" }));
    await save(e, "badges", { persons: persons.slice(0, 2) });
    await submit(e, "badges");
    await setStallAdminFields(admin, e.companyId!, { badgeOverride: 5 });
    expect((await getModuleView(e, "badges")).data.persons).toEqual(persons.slice(0, 2));
    await save(e, "badges", { persons: persons.slice(0, 4) });
    const view = await getModuleView(e, "badges");
    await adminEditModule(admin, "badges", e.companyId!, { persons }, view.version, "Organizer added fifth badge");
    expect((await getModuleView(e, "badges")).submitted?.persons).toEqual(persons);
    expect((await getModuleView(e, "badges")).data.persons).toEqual(persons);
  });
  it("enforces cap from area and admin override", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell", area: 9 });
    const three = { persons: [1, 2, 3].map((i) => ({ name: `Person ${i}`, designation: "Engineer" })) };
    await save(e, "badges", three);
    await expect(submit(e, "badges")).rejects.toMatchObject({ code: "validation" });
    await setStallAdminFields(admin, e.companyId!, { badgeOverride: 3 });
    await submit(e, "badges");
    expect((await getModuleView(e, "badges")).status).toBe("submitted");
  });
});

describe("machinery & equipment", () => {
  const item = { name: "Drill rig", type: "Rig", quantity: "1", length: "5", width: "2", height: "3.5", dimensionUnit: "m", weight: "4", weightUnit: "t", placement: "indoor", arrivalDate: "2027-01-03", arrivalTime: "09:00", unloading: "crane", handlingDetails: "25 t crane", transport: "Low-bed trailer" };

  it("supports multiple items, flags indoor items over 3 m and needs no approval", async () => {
    const e = await makeExhibitor(admin);
    await save(e, "machinery", { items: [item, { ...item, name: "Compressor", height: "1.8", placement: "outdoor", unloading: "forklift" }] });
    await submit(e, "machinery");
    const sub = await ModuleSubmission.findOne({ companyId: e.companyId, module: "machinery" }).lean();
    expect(sub!.flags.filter((f) => f.code === "technical_review")).toHaveLength(1);
    expect((sub!.submitted as { items: unknown[] }).items).toHaveLength(2);
    const v = await getModuleView(e, "machinery");
    expect(v.status).toBe("submitted");
    expect(v.requiresApproval).toBe(false);
    await expect(reviewModule(admin, "machinery", e.companyId!, "approved", 1, "")).rejects.toThrow(/does not need approval/);
    // counts as complete in progress and never enters the approval queue
    const { buildCompanyRows, approvalQueue } = await import("@/server/services/dashboard");
    const row = (await buildCompanyRows(sub!.eventId, { _id: sub!.companyId }))[0];
    const cell = row.modules.find((m) => m.module === "machinery")!;
    expect(cell.awaitingApproval).toBe(false);
    expect((await approvalQueue(admin)).modules.some((m) => m.module === "machinery")).toBe(false);
    expect(await Notification.countDocuments({ userId: admin.userId, title: /Approval needed: Machinery/ })).toBe(0);
  });

  it("Not Required works on its own", async () => {
    const e = await makeExhibitor(admin);
    const v = await getModuleView(e, "machinery");
    await markNotRequired(e, "machinery", v.version);
    expect((await getModuleView(e, "machinery")).status).toBe("not_required");
  });
});

describe("catalogue", () => {
  it("submits a replacement logo despite old missing optional attachments, preserving history", async () => {
    const e = await makeExhibitor(admin);
    const logo = await uploadAsset(e, { kind: "logo", filename: "original.png", data: pngBuffer() });
    const missing = await uploadAsset(e, { kind: "product_photo", filename: "old.png", data: pngBuffer() });
    const good = await uploadAsset(e, { kind: "product_photo", filename: "good.png", data: pngBuffer() });
    const data = { representation: "principal", productsDescription: "Pumps", productsDisplayed: "Pump", logoAssetId: String(logo._id), productPhotoAssetIds: [String(missing._id), String(good._id)] };
    await save(e, "catalogue", data);
    await submit(e, "catalogue");
    await getStorage().delete(missing.storageKey);
    const replacement = await uploadAsset(e, { kind: "logo", filename: "new.png", data: pngBuffer() });
    await save(e, "catalogue", { ...data, logoAssetId: String(replacement._id) });
    await submit(e, "catalogue");
    const current = await ModuleSubmission.findOne({ companyId: e.companyId, module: "catalogue" }).lean();
    for (const form of [current?.submitted, current?.draft]) {
      expect(form?.logoAssetId).toBe(String(replacement._id));
      expect(form?.productPhotoAssetIds).toEqual([String(good._id)]);
    }
    const first = await Revision.findOne({ subjectId: current!._id, revision: 1 }).lean();
    expect(first?.data?.productPhotoAssetIds).toEqual(data.productPhotoAssetIds);
  });

  it("requires logo and own assets; optional assets do not block", async () => {
    const e = await makeExhibitor(admin);
    const other = await makeExhibitor(admin);
    const foreignLogo = await uploadAsset(other, { kind: "logo", filename: "l.png", data: pngBuffer() });
    const data = { representation: "principal", productsDescription: "Pumps and spares", productsDisplayed: "Slurry pump", logoAssetId: foreignLogo._id.toString() };
    await save(e, "catalogue", data);
    await expect(submit(e, "catalogue")).rejects.toThrow(/invalid/);
    const logo = await uploadAsset(e, { kind: "logo", filename: "l.png", data: pngBuffer() });
    await save(e, "catalogue", { ...data, logoAssetId: logo._id.toString(), videoLink: "http://insecure.example.com" });
    await expect(submit(e, "catalogue")).rejects.toMatchObject({ code: "validation" });
    await save(e, "catalogue", { ...data, logoAssetId: logo._id.toString() });
    await submit(e, "catalogue");
    expect((await getModuleView(e, "catalogue")).status).toBe("submitted");
  });
});

describe("record version regressions", () => {
  it("saves an existing version-zero placeholder and rejects truly stale writes", async () => {
    const exhibitor = await makeExhibitor(admin);
    if (!exhibitor.companyId) {
      throw new Error("Test exhibitor must have an assigned company.");
    }

    await ModuleSubmission.create({ eventId: exhibitor.eventId, companyId: exhibitor.companyId, module: "badges", status: "not_started", version: 0 });
    const a = await saveDraft(exhibitor, "badges", { persons: [{ name: "First", designation: "Manager" }] }, 0);
    expect(a.version).toBe(1);
    const b = await submitModule(exhibitor, "badges", a.version);
    expect(b.version).toBe(2);
    const c = await saveDraft(exhibitor, "badges", { persons: [{ name: "Second", designation: "Manager" }] }, b.version);
    const d = await submitModule(exhibitor, "badges", c.version);
    expect(d.version).toBe(4);
    await expect(saveDraft(exhibitor, "badges", { persons: [] }, a.version)).rejects.toMatchObject({ code: "conflict" });
    expect((await getModuleView(exhibitor, "badges")).data.persons[0].name).toBe("Second");
  });
  it("allows a new draft and submit after Not Required without a stale version", async () => {
    const exhibitor = await makeExhibitor(admin);
    const skipped = await markNotRequired(exhibitor, "furniture", 0);
    const id = await itemId("Black Leather Chair");
    const draft = await saveDraft(exhibitor, "furniture", { lines: [{ itemId: id, qty: 1 }] }, skipped.version);
    const result = await submitModule(exhibitor, "furniture", draft.version);
    expect(result.version).toBe(draft.version + 1);
    expect((await getModuleView(exhibitor, "furniture")).status).toBe("submitted");
  });
});
