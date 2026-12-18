import { Clearance, Company, ModuleSubmission, Stall, type ClearanceDoc, type ModuleSubmissionDoc } from "@/server/models";
import { assertAdmin, assertExhibitor, oid, type Actor } from "@/server/actor";
import { isBare } from "@/lib/constants";
import { badRequest, conflict, forbidden, notFound } from "@/server/errors";
import { audit } from "@/server/audit";
import { notifyAdmins, notifyCompany, notifyDepartment } from "./notify";

async function activeCompany(actor: Actor, companyId: string) {
  const company = await Company.findOne({ eventId: oid(actor.eventId), _id: oid(companyId), status: "active" }).lean();
  if (!company) throw notFound();
  return company;
}

async function paymentRecord(actor: Actor, companyId: string) {
  const company = await activeCompany(actor, companyId);
  const clearance = await Clearance.findOneAndUpdate(
    { eventId: company.eventId, companyId: company._id },
    { $setOnInsert: { eventId: company.eventId, companyId: company._id } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  ).lean<ClearanceDoc>();
  if (!clearance) throw notFound();
  return { company, clearance };
}

export async function requestPaymentReview(actor: Actor) {
  assertExhibitor(actor);
  const { company, clearance } = await paymentRecord(actor, actor.companyId!);
  if (clearance.fullPayment?.value || ["requested", "verified"].includes(clearance.paymentReview?.status ?? "")) return;
  const result = await Clearance.updateOne({ _id: clearance._id, version: clearance.version }, {
    $set: { paymentReview: { status: "requested", at: new Date(), by: oid(actor.userId), byName: actor.name, note: "" } },
    $inc: { version: 1 },
  });
  if (!result.matchedCount) throw conflict();
  await audit(actor, "payment.review_requested", { type: "clearance", id: clearance._id, companyId: company._id });
  await notifyDepartment(company.eventId, "accounts", {
    title: "Payment verification requested", body: (company.displayName || company.legalName) + " has requested a payment check.",
    link: "/department", key: `payment-request:${clearance._id}:${clearance.version}`,
  });
}

export async function verifyPayment(actor: Actor, companyId: string, decision: "verified" | "not_received", note: string) {
  if (actor.role !== "accounts") throw forbidden();
  if (decision !== "verified" && decision !== "not_received") throw badRequest("Invalid decision.");
  const { company, clearance } = await paymentRecord(actor, companyId);
  if (clearance.fullPayment?.value) throw badRequest("Payment is already finally approved.");
  if (clearance.paymentReview?.status === "verified") throw badRequest("Payment already verified; awaiting admin approval.");
  if (decision === "not_received" && !note.trim()) throw badRequest("Enter a reason for the exhibitor.");
  const result = await Clearance.updateOne({ _id: clearance._id, version: clearance.version }, {
    $set: { paymentReview: { status: decision, at: new Date(), by: oid(actor.userId), byName: actor.name, note: note.trim().slice(0, 500) } },
    $inc: { version: 1 },
  });
  if (!result.matchedCount) throw conflict();
  await audit(actor, "payment." + decision, { type: "clearance", id: clearance._id, companyId: company._id });
  if (decision === "verified") await notifyAdmins(company.eventId, { title: "Payment ready for final approval", body: (company.displayName || company.legalName) + " payment verified by Accounts Team.", link: "/admin/payment-approvals", key: `payment-verified:${clearance._id}:${clearance.version}` });
  else await notifyCompany(company.eventId, company._id, { title: "Payment verification pending", body: note.trim().slice(0, 500), link: "/portal", key: `payment-not-received:${clearance._id}:${clearance.version}` });
}

export async function verifyDesign(actor: Actor, companyId: string, revision: number, version: number, decision: "approved" | "changes_requested", note: string) {
  if (actor.role !== "technical") throw forbidden();
  if (decision !== "approved" && decision !== "changes_requested") throw badRequest("Invalid decision.");
  const company = await activeCompany(actor, companyId);
  const stall = await Stall.findOne({ eventId: company.eventId, companyId: company._id }).lean();
  if (!stall || !isBare(stall.scheme)) throw badRequest("Design verification is not applicable.");
  const sub = await ModuleSubmission.findOne({ eventId: company.eventId, companyId: company._id, module: "design", status: "submitted" }).lean<ModuleSubmissionDoc>();
  if (!sub?.submitted || sub.revision !== revision || sub.version !== version) throw conflict("The design changed. Open the latest submission.");
  if (sub.technicalReview?.decision === "approved" && sub.technicalReview.revision === revision) throw badRequest("Already verified.");
  if (decision === "changes_requested" && !note.trim()) throw badRequest("Enter the required correction.");
  const review = { revision, decision, by: oid(actor.userId), byName: actor.name, at: new Date(), reason: note.trim().slice(0, 500) };
  const result = await ModuleSubmission.updateOne({ _id: sub._id, version, revision, status: "submitted" }, {
    $set: { technicalReview: review, ...(decision === "changes_requested" ? { status: "changes_requested", review } : {}) },
    $inc: { version: 1 },
  });
  if (!result.matchedCount) throw conflict();
  await audit(actor, "technical." + decision, { type: "module", id: sub._id, companyId: company._id }, { revision });
  if (decision === "approved") await notifyAdmins(company.eventId, { title: "Stall design ready for final approval", body: (company.displayName || company.legalName) + " design verified by Technical Team.", link: `/admin/exhibitors/${companyId}/design`, key: `technical-verified:${sub._id}:${version}` });
  else await notifyCompany(company.eventId, company._id, { title: "Stall design changes requested", body: review.reason, link: "/portal/design", key: `technical-changes:${sub._id}:${version}` });
}

export async function paymentQueue(actor: Actor) {
  if (actor.role !== "accounts") assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const [companies, clearances] = await Promise.all([
    Company.find({ eventId, status: "active" }, { legalName: 1, displayName: 1 }).sort({ legalName: 1 }).lean(),
    Clearance.find({ eventId }, { companyId: 1, fullPayment: 1, paymentReview: 1 }).lean<ClearanceDoc[]>(),
  ]);
  const lookup = new Map(clearances.map(c => [String(c.companyId), c]));
  return companies.map(c => ({ company: c, clearance: lookup.get(String(c._id)) })).sort((a,b) => Number(b.clearance?.paymentReview?.status === "requested") - Number(a.clearance?.paymentReview?.status === "requested"));
}

export async function designQueue(actor: Actor) {
  if (actor.role !== "technical") throw forbidden();
  const eventId = oid(actor.eventId);
  const [companies, stalls, submissions] = await Promise.all([
    Company.find({ eventId, status: "active" }, { legalName: 1, displayName: 1 }).lean(),
    Stall.find({ eventId, scheme: { $in: ["indoor_bare", "outdoor_bare"] } }, { companyId: 1, hall: 1, stallNumber: 1, areaSqm: 1, scheme: 1 }).lean(),
    ModuleSubmission.find({ eventId, module: "design", status: { $in: ["submitted", "changes_requested", "approved", "rejected"] } }).sort({ submittedAt: 1 }).lean<ModuleSubmissionDoc[]>(),
  ]);
  const byCompany = new Map(companies.map(c => [String(c._id), c]));
  const byStall = new Map(stalls.map(s => [String(s.companyId), s]));
  return submissions.flatMap(sub => {
    const company = byCompany.get(String(sub.companyId));
    const stall = byStall.get(String(sub.companyId));
    return company && stall && sub.submitted ? [{ company, stall, sub }] : [];
  });
}
