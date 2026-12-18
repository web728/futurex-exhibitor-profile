import { Types } from "mongoose";
import { Clearance, Company, Counter, Event, ModuleSubmission, Pass, type ClearanceDoc, type EventDoc } from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest, conflict, notFound } from "@/server/errors";
import { notifyCompany, notifyAdmins } from "./notify";
import { possessionIsApproved } from "@/lib/clearance-state";
import { revokePass } from "./passes";

export type ClearanceField = "fullPayment" | "organizerDues" | "contractorDues" | "exitReleased" | "bonafideReleased";

const LABELS: Record<ClearanceField, string> = {
  fullPayment: "Full payment",
  organizerDues: "Organizer dues",
  contractorDues: "Contractor dues",
  exitReleased: "Exit Gate Pass release",
  bonafideReleased: "Bonafide Exhibitor Certificate release",
};

/**
 * Record a manual confirmation. There is no ledger or payment module – staff confirm offline checks.
 * Guards: exit release needs organizer + contractor dues (or N/A); bonafide needs full payment.
 */
export async function setClearance(actor: Actor, companyId: string, field: ClearanceField, value: boolean, note = "", notApplicable = false, notifyExistingWithdrawal = false) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const cid = oid(companyId);
  if (!(await Company.exists({ _id: cid, eventId, status: "active" }))) throw notFound();
  const current =
    (await Clearance.findOne({ eventId, companyId: cid }).lean<ClearanceDoc>()) ??
    ((await Clearance.create({ eventId, companyId: cid })).toObject() as ClearanceDoc);

  // Admins may independently confirm actual receipt when Accounts is unavailable.
  const directPaymentApproval = value && field === "fullPayment" && !current.fullPayment?.value && current.paymentReview?.status !== "verified";
  if (value && field === "exitReleased") {
    if (!current.organizerDues?.value) throw badRequest("Confirm organizer dues are cleared before releasing the exit pass.");
    if (!(current.contractorDues?.value || current.contractorDues?.notApplicable)) throw badRequest("Confirm contractor dues are cleared (or not applicable) before releasing the exit pass.");
  }
  if (value && field === "bonafideReleased" && !current.fullPayment?.value) throw badRequest("Confirm full payment before releasing the bonafide certificate.");
  if (notifyExistingWithdrawal && (field !== "fullPayment" || value || current.fullPayment?.value || !current.fullPayment?.at)) throw badRequest("Only previously withdrawn payments can receive this correction.");
  const withdrawal = !value && (!!current[field]?.value || (field === "contractorDues" && !!current.contractorDues?.notApplicable && !notApplicable));
  const reason = note.trim().slice(0, 500) || "Approval withdrawn by the organizer. Please contact the organizer to resolve the outstanding requirement.";
  const withdrawExit = !value && (field === "exitReleased" || field === "organizerDues" || (field === "contractorDues" && !notApplicable));

  const now = new Date();
  // Reconfirming an already released certificate preserves its issuance and outbox key.
  const issuedAt = value && field === "bonafideReleased" && current.bonafideReleased?.value
    ? current.bonafideReleased.at ?? now : now;
  const set: Record<string, unknown> = {
    [`${field}.value`]: value,
    [`${field}.by`]: oid(actor.userId),
    [`${field}.byName`]: actor.name,
    [`${field}.at`]: issuedAt,
    [`${field}.note`]: value || notApplicable ? note.slice(0, 500) : reason,
  };
  if (field === "contractorDues") set["contractorDues.notApplicable"] = notApplicable && !value ? true : notApplicable;
  const dependent: string[] = [];
  function withdrawDependent(key: ClearanceField) {
    if (!current[key]?.value) return;
    Object.assign(set, { [`${key}.value`]: false, [`${key}.by`]: oid(actor.userId), [`${key}.byName`]: actor.name, [`${key}.at`]: now, [`${key}.note`]: reason });
    dependent.push(LABELS[key]);
  }
  // A previous withdrawal (including a legacy record) must never revive an old possession letter.
  if (field === "fullPayment" && (!value || !current.fullPayment?.value)) {
    if (!value) {
      set.paymentReview = null;
      set.possessionWithdrawnAt = now;
      withdrawDependent("bonafideReleased");
    } else {
      set.possessionWithdrawnAt = current.possessionWithdrawnAt ?? current.fullPayment?.at ?? now;
      withdrawDependent("bonafideReleased");
    }
  }
  if (withdrawExit && field !== "exitReleased") withdrawDependent("exitReleased");
  const updated = await Clearance.updateOne({ _id: current._id, version: current.version }, { $set: set, $inc: { version: 1 } });
  if (!updated.matchedCount) throw conflict();
  await audit(actor, `clearance.${field}.${value ? "set" : "unset"}`, { type: "clearance", id: current._id, companyId: cid }, { note, notApplicable, ...(directPaymentApproval ? { approvalPath: "direct_admin" } : {}) });

  // Reset only the approval; the exhibitor's submitted data and revision history stay intact.
  if (field === "fullPayment" && (!value || !current.fullPayment?.value)) {
    const cutoff = value ? (current.possessionWithdrawnAt ?? current.fullPayment?.at ?? now) : now;
    const possession = await ModuleSubmission.findOneAndUpdate(
      { eventId, companyId: cid, module: "possession", status: "approved", $or: [{ "review.at": { $lte: cutoff } }, { "review.at": null }] },
      { $set: { status: "submitted", review: null }, $inc: { version: 1 } },
      { returnDocument: "before" },
    ).lean();
    if (possession) {
      dependent.push("Stall Possession Authorization");
      await audit(actor, "possession.approval_withdrawn", { type: "module", id: possession._id, companyId: cid }, { reason, revision: possession.revision });
    }
  }
  if (withdrawExit || (value && field === "exitReleased" && !current.exitReleased?.value)) {
    const exit = await Pass.findOne({ eventId, companyId: cid, type: "exit", status: "approved" }).lean();
    if (exit) {
      await revokePass(actor, String(exit._id), reason);
      dependent.push("Approved Exit Gate Pass");
    }
  }
  if (!value && (withdrawal || dependent.length || notifyExistingWithdrawal)) {
    const body = `${LABELS[field]} approval has been withdrawn. ${dependent.length ? "Also withdrawn: " + dependent.join(", ") + ". " : ""}Reason: ${reason} Your other submitted forms are unchanged. Please review your status in the portal.`;
    await notifyCompany(eventId, cid, { title: "Approval withdrawn", body, link: "/portal", key: `clearance-withdrawn:${cid}:${current.version}:${field}` });
    await notifyAdmins(eventId, { title: "Exhibitor approval withdrawn", body, link: `/admin/exhibitors/${cid}`, companyId: cid, key: `clearance-admin-withdrawn:${cid}:${current.version}:${field}`, email: false });
  }

  if (value && field === "fullPayment" && !current.fullPayment?.value) await notifyCompany(eventId, cid, { title: "Payment approved", body: "Your payment has been confirmed by the organizer.", link: "/portal", key: `payment-final:${cid}:${current.version}` });
  if (value && field === "exitReleased") {
    await notifyCompany(eventId, cid, { title: "Exit pass clearance confirmed", body: "Dues clearance is confirmed. If you have already submitted your exit pass, the organizer can now approve it. Otherwise, submit your details for approval.", link: "/portal/passes", key: `exit-released:${cid}:${now.getTime()}` });
  }
  if (value && field === "bonafideReleased") {
    await notifyCompany(eventId, cid, { title: "Bonafide exhibitor certificate available", body: "Your bonafide exhibitor certificate is attached and can also be downloaded from the portal.", link: "/portal/downloads#official-documents", key: `bonafide:${cid}:${issuedAt.getTime()}`, documentKind: "bonafide", documentIssuedAt: issuedAt });
  }
  return LABELS[field];
}

const DOC_CODES = { possession: "PA", bonafide: "BC" } as const;

/** Assign a stable document number on first issue (atomic counter; never changes afterwards). */
async function ensureDocumentNumber(eventId: Types.ObjectId, companyId: Types.ObjectId, kind: keyof typeof DOC_CODES): Promise<string> {
  const existing = await Clearance.findOne({ eventId, companyId }, { documentNumbers: 1 }).lean<ClearanceDoc>();
  if (existing?.documentNumbers?.[kind]) return existing.documentNumbers[kind]!;
  const event = await Event.findById(eventId, { passPrefix: 1 }).lean<EventDoc>();
  const c = await Counter.findOneAndUpdate({ _id: `${eventId.toString()}:${DOC_CODES[kind]}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean();
  const number = `${event?.passPrefix ?? "DOC"}-${DOC_CODES[kind]}-${String(c!.seq).padStart(4, "0")}`;
  // Set only if still unset; under a race the first writer wins and the other counter value is simply skipped.
  await Clearance.updateOne({ eventId, companyId, [`documentNumbers.${kind}`]: null }, { $set: { [`documentNumbers.${kind}`]: number } });
  const after = await Clearance.findOne({ eventId, companyId }, { documentNumbers: 1 }).lean<ClearanceDoc>();
  return after?.documentNumbers?.[kind] ?? number;
}

export interface IssuedDocument {
  kind: "possession" | "bonafide";
  available: boolean;
  number: string | null;
  issuedAt: Date | null;
}

export async function documentAvailability(eventId: string, companyId: string) {
  const ev = oid(eventId);
  const cid = oid(companyId);
  const [clearance, possession] = await Promise.all([
    Clearance.findOne({ eventId: ev, companyId: cid }).lean<ClearanceDoc>(),
    ModuleSubmission.findOne({ eventId: ev, companyId: cid, module: "possession" }, { status: 1, review: 1, submitted: 1, revision: 1 }).lean(),
  ]);
  const possessionAuthorized = possessionIsApproved(clearance, possession);
  const bonafideReleased = !!clearance?.bonafideReleased?.value && !!clearance?.fullPayment?.value;
  const documents: IssuedDocument[] = [
    {
      kind: "possession",
      available: possessionAuthorized,
      number: possessionAuthorized ? await ensureDocumentNumber(ev, cid, "possession") : (clearance?.documentNumbers?.possession ?? null),
      issuedAt: possessionAuthorized ? (possession?.review?.at ?? null) : null,
    },
    {
      kind: "bonafide",
      available: bonafideReleased,
      number: bonafideReleased ? await ensureDocumentNumber(ev, cid, "bonafide") : (clearance?.documentNumbers?.bonafide ?? null),
      issuedAt: bonafideReleased ? (clearance?.bonafideReleased?.at ?? null) : null,
    },
  ];
  return { possessionAuthorized, bonafideReleased, clearance, possession, documents };
}
