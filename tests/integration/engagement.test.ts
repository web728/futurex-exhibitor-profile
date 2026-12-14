import { beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID, createHmac } from "node:crypto";
import { Company, Event, Visitor, Interaction, VisitMeeting, Outbox, EngagementMessage } from "@/server/models";
import { makeAdmin, makeExhibitor, setupEvent } from "../support/factory";
import { captureScan, decideMeeting, lookupBadge, publicDirectory, registerVisitor, requestMeeting, scannerOwner, setVisitorStatus, staffDashboard, visitorDashboard, importWarpBayRoster, saveLeadFollowup, sendExternalVisitorAccess, sendVisitorMessage, sendExhibitorMessage, visitorMessages, staffMessages } from "@/server/services/engagement";
import { verifyMetaSignature } from "@/server/services/engagement-whatsapp";
import { dayInZone } from "@/lib/engagement";
import { oid, type Actor } from "@/server/actor";
let admin: Actor, exhibitor: Actor, other: Actor;
beforeAll(async () => {
  const event = await setupEvent();
  await Event.updateOne({ _id: event._id }, { $set: { startDate: new Date(Date.now() - 3 * 86400000), endDate: new Date(Date.now() + 3 * 86400000) } });
  admin = await makeAdmin(); exhibitor = await makeExhibitor(admin, { companyName: "Published Mining Pumps" }); other = await makeExhibitor(admin, { companyName: "Private Company" });
  if (!exhibitor.companyId) throw new Error("Exhibitor company is missing.");
  await Company.updateOne({ _id: oid(exhibitor.companyId) }, { $set: { "marketing.publishConsent": true } });
});
function input(email: string, shareContact = false) { return { name: "Buyer Test", email, phone: "+91 90000 00000", company: "Buyer Company", designation: "Buyer", interests: "Mining pumps", consent: true, shareContact }; }
describe("visitor engagement", () => {
  it("requires approval, preserves consent and counts repeat scans without duplicate requests", async () => {
    vi.stubEnv("VISITOR_AUTO_APPROVE", "false");
    try {
      const registration = await registerVisitor(input("buyer-engagement@example.com"));
      const visitor = await Visitor.findOne({ email: "buyer-engagement@example.com" }).lean();
      if (!visitor) throw new Error("Missing visitor");
      expect((await visitorDashboard(registration.access)).badge).toBeNull();
      await expect(lookupBadge(exhibitor, visitor.badgeCode)).rejects.toThrow(/invalid|pending|not verified/i);
      await expect(setVisitorStatus(exhibitor, String(visitor._id), "approved")).rejects.toThrow();
      await setVisitorStatus(admin, String(visitor._id), "approved");
      expect((await visitorDashboard(registration.access)).badge).toBe(visitor.badgeCode);
      const now = Date.now();
      const first = { badge: visitor.badgeCode, requestId: randomUUID(), owner: scannerOwner(exhibitor), observedAt: new Date(now - 2 * 86400000).toISOString(), offline: true, rating: 5, notes: "Needs quotation" };
      await captureScan(exhibitor, first);
      expect((await captureScan(exhibitor, first)).duplicate).toBe(true);
      expect((await captureScan(exhibitor, { ...first, requestId: randomUUID() })).duplicate).toBe(true);
      await captureScan(exhibitor, { ...first, requestId: randomUUID(), observedAt: new Date(now - 86400000).toISOString() });
      await captureScan(exhibitor, { ...first, requestId: randomUUID(), observedAt: new Date(now - 1000).toISOString() });
      await expect(captureScan(other, first)).rejects.toThrow(/another account/i);
      const dashboard = await staffDashboard(exhibitor);
      expect(dashboard.totalBoothVisits).toBe(3); expect(dashboard.uniqueBoothVisitors).toBe(1); expect(dashboard.repeatVisits).toBe(2);
      expect(dashboard.rows.every((r) => r.email === "" && r.phone === "")).toBe(true);
      expect((await staffDashboard(other)).totalBoothVisits).toBe(0);
      expect(await Interaction.countDocuments({ visitorId: visitor._id })).toBe(3);
      await setVisitorStatus(admin, String(visitor._id), "revoked");
      await expect(lookupBadge(exhibitor, visitor.badgeCode)).rejects.toThrow();
      await expect(visitorDashboard(registration.access)).rejects.toThrow();
    } finally { vi.unstubAllEnvs(); }
  });
  it("publishes consented companies only, prevents another exhibitor accepting a meeting", async () => {
    vi.stubEnv("VISITOR_AUTO_APPROVE", "true");
    try {
      const directory = await publicDirectory();
      expect(directory.some((r) => r.id === exhibitor.companyId)).toBe(true);
      expect(directory.some((r) => r.id === other.companyId)).toBe(false);
      const r = await registerVisitor(input("meeting-engagement@example.com", true));
      const day = dayInZone(new Date(Date.now() + 86400000), "Asia/Kolkata");
      const meeting = { companyId: exhibitor.companyId!, day, time: "12:00", message: "Plan a stall visit" };
      await requestMeeting(r.access, meeting);
      await expect(requestMeeting(r.access, meeting)).rejects.toThrow(/already requested/i);
      const row = await VisitMeeting.findOne({ companyId: oid(exhibitor.companyId!) }).lean();
      if (!row) throw new Error("Missing meeting");
      await expect(decideMeeting(other, String(row._id), "accepted")).rejects.toThrow();
      await decideMeeting(exhibitor, String(row._id), "accepted");
      expect((await visitorDashboard(r.access)).meetings[0].status).toBe("accepted");
    } finally { vi.unstubAllEnvs(); }
  });
  it("rejects altered Meta webhook payloads", () => {
    const secret = "test-only-signature-secret"; const body = Buffer.from('{"object":"whatsapp_business_account"}');
    const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, signature, secret)).toBe(true);
    expect(verifyMetaSignature(Buffer.from("changed"), signature, secret)).toBe(false);
    expect(verifyMetaSignature(body, null, secret)).toBe(false);
  });
});

describe("existing Warp Bay badges and private networking", () => {
  const badge = ["5OM&IIE27WBTEST01", "0123456789ABCDEF01234567", "Synthetic Visitor", "Buyer", "Example Company"].join("\t");
  it("captures existing badges as unverified booth leads, verifies roster without duplicating, and protects contact sharing", async () => {
    vi.stubEnv("WARP_BAY_CAPTURE_ENABLED", "true");
    try {
      const preview = await lookupBadge(exhibitor, badge);
      expect(preview).toMatchObject({ name: "Synthetic Visitor", verified: false, email: "", phone: "" });
      const input = { badge, requestId: randomUUID(), owner: scannerOwner(exhibitor), observedAt: new Date(Date.now() - 86400000).toISOString(), offline: true, rating: 5, notes: "Quotation" };
      await expect(captureScan(admin, { ...input, requestId: randomUUID(), owner: scannerOwner(admin) })).rejects.toThrow(/not verified/i);
      await captureScan(exhibitor, input);
      expect((await captureScan(exhibitor, input)).duplicate).toBe(true);
      const visitor = await Visitor.findOne({ eventId: oid(admin.eventId), source: "warpbay" }).lean();
      if (!visitor) throw new Error("External visitor was not saved.");
      expect(visitor.status).toBe("pending");
      await expect(setVisitorStatus(admin, String(visitor._id), "approved")).rejects.toThrow(/roster|authorized registration list/i);
      const roster = { confirmed: true, rows: [{ badge, email: "warpbay-test@example.com", phone: "+91 90000 00000", shareContact: false, interests: "Mining pumps" }] };
      await expect(importWarpBayRoster(exhibitor, roster)).rejects.toThrow();
      expect((await importWarpBayRoster(admin, roster)).results[0].ok).toBe(true);
      expect((await importWarpBayRoster(admin, roster)).results[0].ok).toBe(true);
      expect(await Visitor.countDocuments({ eventId: oid(admin.eventId), source: "warpbay" })).toBe(1);
      expect((await lookupBadge(exhibitor, badge)).email).toBe("");
      expect((await lookupBadge(admin, badge)).email).toBe("warpbay-test@example.com");
      await captureScan(exhibitor, { ...input, requestId: randomUUID(), observedAt: new Date(Date.now() - 1000).toISOString() });
      await captureScan(admin, { ...input, requestId: randomUUID(), owner: scannerOwner(admin) });
      const dashboard = await staffDashboard(exhibitor);
      const lead = dashboard.leads.find((r) => r.visitorId === String(visitor._id));
      expect(lead).toMatchObject({ visits: 2, verification: "approved", email: "" });
      expect(dashboard.rows.some((r) => r.visitorId === String(visitor._id) && !r.verifiedAtCapture)).toBe(true);
      const followup = { visitorId: String(visitor._id), version: 0, stage: "quotation", nextAction: "Send quote", followUpOn: "2027-01-12" };
      await expect(saveLeadFollowup(other, followup)).rejects.toThrow();
      expect((await saveLeadFollowup(exhibitor, followup)).version).toBe(1);
      await expect(saveLeadFollowup(exhibitor, followup)).rejects.toThrow(/newer/i);
      await sendExternalVisitorAccess(admin, String(visitor._id));
      const email = await Outbox.findOne({ template: "visitor-external-access", to: "warpbay-test@example.com" }).lean();
      const access = /Private access code: ([A-Za-z0-9_-]{43})/.exec(email?.text || "")?.[1];
      if (!access) throw new Error("Expected a queued access credential.");
      const visitorView = await visitorDashboard(access);
      expect(visitorView.externalBadge).toBe(true); expect(visitorView.badge).toBeNull();
      const message = { targetId: exhibitor.companyId!, requestId: randomUUID(), body: "Can we meet at the stall?" };
      await sendVisitorMessage(access, message); await sendVisitorMessage(access, message);
      expect(await EngagementMessage.countDocuments({ requestId: message.requestId })).toBe(1);
      await expect(sendExhibitorMessage(other, { targetId: String(visitor._id), requestId: randomUUID(), body: "Unauthorized" })).rejects.toThrow();
      await sendExhibitorMessage(exhibitor, { targetId: String(visitor._id), requestId: randomUUID(), body: "Yes, please visit us." });
      expect((await visitorMessages(access)).messages).toHaveLength(2);
      expect((await staffMessages(other)).messages).toHaveLength(0);
      await setVisitorStatus(admin, String(visitor._id), "revoked");
      await expect(lookupBadge(exhibitor, badge)).rejects.toThrow();
      await expect(visitorMessages(access)).rejects.toThrow();
    } finally { vi.unstubAllEnvs(); }
  }, 120000);
});

describe("website registration linking", () => {
  it("links an existing captured badge without duplicating visits and keeps entrance verification separate", async () => {
    const badge = ["5OM&IIE27WBTEST99", "1123456789ABCDEF01234567", "Linked Buyer", "Manager", "Linked Company"].join("\t");
    vi.stubEnv("FUTUREX_VISITOR_SOURCE_URL", "https://example.test/api/internal/visitor-directory");
    vi.stubEnv("FUTUREX_VISITOR_SYNC_SECRET", "s".repeat(64));
    vi.stubEnv("FUTUREX_VISITOR_SOURCE_EVENT_ID", admin.eventId);
    vi.stubEnv("FUTUREX_WARPBAY_ID_CONFIRMED", "false");
    vi.stubEnv("WARP_BAY_CAPTURE_ENABLED", "true");
    try {
      const scan = { badge, requestId: randomUUID(), owner: scannerOwner(exhibitor), observedAt: new Date(Date.now() - 86400000).toISOString(), offline: true, rating: 5, notes: "Existing visit" };
      await captureScan(exhibitor, scan);
      const before = await Visitor.findOne({ eventId: oid(admin.eventId), name: "Linked Buyer" }).lean();
      if (!before) throw new Error("Missing prior visitor.");
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ matched: true, registrationId: "2123456789abcdef01234567", name: "Linked Buyer", company: "Linked Company", designation: "Manager", email: "linked-buyer@example.com", phone: "+919000000000", interests: "Pumps", shareContact: false })));
      vi.stubEnv("FUTUREX_WARPBAY_ID_CONFIRMED", "true");
      expect(await lookupBadge(exhibitor, badge)).toMatchObject({ verified: true, websiteMatched: true, visits: 1, email: "", phone: "" });
      expect(await Visitor.countDocuments({ eventId: oid(admin.eventId), name: "Linked Buyer" })).toBe(1);
      const after = await Visitor.findById(before._id).lean();
      expect(after?.email).toBe("linked-buyer@example.com");
      await expect(captureScan(admin, { ...scan, requestId: randomUUID(), owner: scannerOwner(admin) })).rejects.toThrow(/entrance/i);
      await captureScan(exhibitor, { ...scan, requestId: randomUUID(), observedAt: new Date(Date.now() - 1000).toISOString() });
      expect(await Interaction.countDocuments({ visitorId: before._id })).toBe(2);
      await setVisitorStatus(admin, String(before._id), "revoked");
      await expect(lookupBadge(exhibitor, badge)).rejects.toThrow();
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  }, 120000);
});
