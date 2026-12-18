import { verifyPayment } from "@/server/services/department";
import { beforeAll, describe, expect, it } from "vitest";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";
import { Outbox, OfficialDocumentSnapshot, ModuleSubmission, Clearance } from "@/server/models";
import { setClearance } from "@/server/services/clearance";
import { getModuleView, reviewModule, saveDraft, submitModule } from "@/server/services/modules";
import { documentEmailAttachment, getOfficialDocument } from "@/server/services/official-documents";
import { processOutbox } from "@/server/messaging/outbox";
import type { OutgoingEmail } from "@/server/messaging/adapters";

let admin: Actor;
beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin("admin");
});

describe("official documents and approval email attachments", () => {
  it("uses the identical saved PDF in the portal and both approval emails", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell" });
    await expect(getOfficialDocument(e.eventId, e.companyId!, "possession")).rejects.toThrow();
    await expect(getOfficialDocument(e.eventId, e.companyId!, "bonafide")).rejects.toThrow();
    const form = await getModuleView(e, "possession");
    await saveDraft(e, "possession", { representativeName: "S. Rao", designation: "Site lead", phone: "+91 90000 11111", email: "" }, form.version);
    await submitModule(e, "possession", (await getModuleView(e, "possession")).version);
    await verifyPayment(await makeAdmin("accounts"), e.companyId!, "verified", "");
    await setClearance(admin, e.companyId!, "fullPayment", true);
    await reviewModule(admin, "possession", e.companyId!, "approved", 1, "");
    await setClearance(admin, e.companyId!, "bonafideReleased", true);
    // Duplicate confirmation must not create duplicate email jobs or change the issuance.
    await reviewModule(admin, "possession", e.companyId!, "approved", 1, "");
    await setClearance(admin, e.companyId!, "bonafideReleased", true);
    expect(await Outbox.countDocuments({ to: e.email, documentKind: { $in: ["possession", "bonafide"] } })).toBe(2);
    const possession = await getOfficialDocument(e.eventId, e.companyId!, "possession");
    const delivered: OutgoingEmail[] = [];
    await processOutbox({ limit: 100, email: { name: "test", async send(message) {
      delivered.push(message);
      return { status: "sent", provider: "test", providerMessageId: "test-id" };
    } } });
    const attached = delivered.filter(m => m.to === e.email && m.attachments?.length);
    expect(attached).toHaveLength(2);
    const bonafide = await getOfficialDocument(e.eventId, e.companyId!, "bonafide");
    for (const pdf of [possession, bonafide]) {
      expect(pdf.pdf.subarray(0, 5).toString()).toBe("%PDF-");
      const attachment = attached.flatMap(m => m.attachments ?? []).find(a => a.filename === pdf.filename);
      expect(attachment?.content.equals(pdf.pdf)).toBe(true);
      expect(attachment?.contentType).toBe("application/pdf");
    }
    expect(await OfficialDocumentSnapshot.countDocuments({ companyId: e.companyId })).toBe(2);
  });

  it("blocks a queued attachment after the certificate is withdrawn or recipient changes", async () => {
    const e = await makeExhibitor(admin);
    await verifyPayment(await makeAdmin("accounts"), e.companyId!, "verified", "");
    await setClearance(admin, e.companyId!, "fullPayment", true);
    await setClearance(admin, e.companyId!, "bonafideReleased", true);
    const msg = await Outbox.findOne({ to: e.email, documentKind: "bonafide" }).lean();
    expect(msg).toBeTruthy();
    await expect(documentEmailAttachment({ ...msg!, to: "wrong@example.test" })).rejects.toThrow(/access/);
    await setClearance(admin, e.companyId!, "bonafideReleased", false);
    await expect(documentEmailAttachment(msg!)).rejects.toThrow();
    await expect(getOfficialDocument(e.eventId, e.companyId!, "bonafide")).rejects.toThrow();
  });
});

it("withdraws dependent possession and bonafide, preserves the submission, and queues a correction", async () => {
  const e = await makeExhibitor(admin);
  const form = await getModuleView(e, "possession");
  await saveDraft(e, "possession", { representativeName: "S. Rao", designation: "Site lead", phone: "+91 90000 11111", email: "" }, form.version);
  await submitModule(e, "possession", (await getModuleView(e, "possession")).version);
  await setClearance(admin, e.companyId!, "fullPayment", true);
  await reviewModule(admin, "possession", e.companyId!, "approved", 1, "");
  await setClearance(admin, e.companyId!, "bonafideReleased", true);
  const before = await ModuleSubmission.findOne({ companyId: e.companyId, module: "possession" }).lean();
  await setClearance(admin, e.companyId!, "fullPayment", false, "Approved by mistake");
  const after = await ModuleSubmission.findOne({ companyId: e.companyId, module: "possession" }).lean();
  expect(after?.submitted).toEqual(before?.submitted);
  expect(after?.status).toBe("submitted");
  expect((await Clearance.findOne({ companyId: e.companyId }).lean())?.bonafideReleased.value).toBe(false);
  await expect(getOfficialDocument(e.eventId, e.companyId!, "possession")).rejects.toThrow();
  await expect(getOfficialDocument(e.eventId, e.companyId!, "bonafide")).rejects.toThrow();
  expect(await Outbox.countDocuments({ to: e.email, subject: "Approval withdrawn" })).toBe(1);
  await setClearance(admin, e.companyId!, "fullPayment", true);
  await expect(getOfficialDocument(e.eventId, e.companyId!, "possession")).rejects.toThrow();
});
