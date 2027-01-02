import { Types } from "mongoose";
import { Clearance, Company, Membership, ModuleSubmission, Stall, User, type ClearanceDoc, type CompanyDoc, type StallDoc, type UserDoc } from "@/server/models";
import { assertAdmin, isAdmin, oid, resolveCompanyId, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest, conflict, forbidden, invalid, notFound } from "@/server/errors";
import { profileSchema, stallSchema, type ProfileInput, type StallInput } from "@/lib/schemas";
import { SCHEME_LABELS, isBare, type ModuleKey, type Scheme } from "@/lib/constants";
import { badgeCap, type ShellAllocation } from "@/lib/calc";
import { currencyForCountry } from "@/lib/currency";
import { normalizeWebsite } from "@/lib/sanitize";
import { notifyAdmins, notifyCompany } from "./notify";

export interface CompanyBundle {
  company: CompanyDoc;
  stall: StallDoc | null;
  duplicateStallCompanies: { id: string; name: string }[];
  clearance: ClearanceDoc | null;
  account: Pick<UserDoc, "_id" | "email" | "status" | "lastLoginAt" | "mustChangePassword"> | null;
}

export async function getCompanyBundle(eventId: Types.ObjectId, companyId: Types.ObjectId): Promise<CompanyBundle> {
  const [company, stall, clearance, membership] = await Promise.all([
    Company.findOne({ _id: companyId, eventId }).lean<CompanyDoc>(),
    Stall.findOne({ eventId, companyId }).lean<StallDoc>(),
    Clearance.findOne({ eventId, companyId }).lean<ClearanceDoc>(),
    Membership.findOne({ eventId, companyId }).lean(),
  ]);
  if (!company) throw notFound("Company not found.");
  let duplicateStallCompanies: { id: string; name: string }[] = [];
  if (stall) {
    const dups = await Stall.find({ eventId, stallKey: stall.stallKey, companyId: { $ne: companyId } }, { companyId: 1 }).lean();
    if (dups.length) {
      const cos = await Company.find({ _id: { $in: dups.map((d) => d.companyId) } }, { legalName: 1, displayName: 1 }).lean();
      duplicateStallCompanies = cos.map((c) => ({ id: c._id.toString(), name: c.displayName || c.legalName }));
    }
  }
  const account = membership
    ? await User.findById(membership.userId, { email: 1, status: 1, lastLoginAt: 1, mustChangePassword: 1 }).lean<CompanyBundle["account"]>()
    : null;
  return { company, stall, duplicateStallCompanies, clearance, account };
}

export async function getBundleForActor(actor: Actor, companyId?: string | null) {
  const cid = resolveCompanyId(actor, companyId);
  return getCompanyBundle(oid(actor.eventId), cid);
}

function isProfileComplete(c: Pick<CompanyDoc, "legalName" | "displayName" | "address" | "contact" | "country">): boolean {
  return !!(c.legalName && !c.legalName.startsWith("Pending profile") && c.displayName && c.address?.line1 && c.address?.city && c.country && c.contact?.name && c.contact?.phone && c.contact?.email);
}
export { isProfileComplete };

export async function updateProfile(actor: Actor, input: ProfileInput & { companyId?: string; expectedVersion: number }) {
  const companyId = resolveCompanyId(actor, input.companyId);
  const eventId = oid(actor.eventId);
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const p = parsed.data;
  let website = "";
  if (p.website.trim()) {
    const w = normalizeWebsite(p.website);
    if (!w) throw invalid([{ path: "website", message: "Enter a valid website address." }]);
    website = w;
  }
  const current = await Company.findOne({ _id: companyId, eventId }).lean<CompanyDoc>();
  if (!current) throw notFound();
  if (current.status === "cancelled" && !isAdmin(actor)) throw forbidden();
  if (!isAdmin(actor) && currencyForCountry(current.country) !== currencyForCountry(p.country)) {
    const previous = await ModuleSubmission.exists({ eventId, companyId, module: { $in: ["furniture", "power", "design"] }, submittedAt: { $ne: null } });
    if (previous) throw forbidden("Billing country changes after submission require organizer assistance.");
  }
  const update = {
    legalName: p.legalName,
    displayName: p.displayName,
    address: p.address,
    country: p.country,
    website,
    ...(p.socialLinks === undefined ? {} : {
      socialLinks: { ...current.socialLinks, ...Object.fromEntries(Object.entries(p.socialLinks).filter(([, value]) => value !== undefined)) },
    }),
    contact: { ...p.contact, email: p.contact.email.toLowerCase() },
    gstin: p.gstin,
    iec: p.iec,
    billingSameAsAddress: p.billingSameAsAddress,
    billingAddress: p.billingSameAsAddress ? null : (p.billingAddress ?? null),
  };
  const complete = isProfileComplete({ ...update } as CompanyDoc);
  const res = await Company.updateOne(
    { _id: companyId, eventId, version: input.expectedVersion },
    { $set: { ...update, profileCompletedAt: complete ? (current.profileCompletedAt ?? new Date()) : null }, $inc: { version: 1 } },
  );
  if (res.matchedCount !== 1) throw conflict();
  await audit(actor, "profile.updated", { type: "company", id: companyId, companyId }, { byAdmin: isAdmin(actor) });
  if (isAdmin(actor)) {
    await notifyCompany(eventId, companyId, {
      title: "Your company profile was updated by the organizer",
      body: "The organizer corrected details in your company profile. Please review them.",
      link: "/portal/profile",
      key: `profile-admin-edit:${companyId}:${current.version + 1}`,
    });
  }
  return { version: current.version + 1 };
}

const STALL_DEPENDENT_MODULES: ModuleKey[] = ["fascia", "design", "badges", "possession", "furniture", "power"];

/**
 * Create or update the stall. Exhibitors may enter it while unconfirmed; once an admin confirms,
 * only admins can correct it. Changes flag affected submissions (history is never deleted).
 */
export async function upsertStallInternal(
  eventId: Types.ObjectId,
  companyId: Types.ObjectId,
  input: { stallNumber: string; hall: string; zone: string; areaSqm: number; scheme: Scheme },
  actor: Actor,
  byAdmin: boolean,
  expectedVersion?: number,
) {
  const stallKey = `${input.hall}|${input.stallNumber}`;
  const existing = await Stall.findOne({ eventId, companyId }).lean<StallDoc>();
  if (!existing) {
    if (expectedVersion !== undefined && expectedVersion !== 0) throw conflict();
    const doc = await Stall.create({ eventId, companyId, ...input, stallKey, confirmed: byAdmin, updatedBy: oid(actor.userId), version: 1 });
    return { stall: doc.toObject() as StallDoc, changed: [] as string[] };
  }
  if (!byAdmin && existing.confirmed) throw forbidden("Stall details have been confirmed by the organizer. Contact the organizer for corrections.");
  if (expectedVersion !== undefined && existing.version !== expectedVersion) throw conflict();
  const changed: string[] = [];
  if (existing.stallNumber !== input.stallNumber || existing.hall !== input.hall) changed.push(`stall ${existing.hall}/${existing.stallNumber} → ${input.hall}/${input.stallNumber}`);
  if (existing.areaSqm !== input.areaSqm) changed.push(`area ${existing.areaSqm} → ${input.areaSqm} m²`);
  if (existing.scheme !== input.scheme) changed.push(`scheme ${SCHEME_LABELS[existing.scheme]} → ${SCHEME_LABELS[input.scheme]}`);
  if (existing.zone !== input.zone) changed.push(`zone → ${input.zone || "—"}`);
  const res = await Stall.updateOne(
    { _id: existing._id, version: existing.version },
    { $set: { ...input, stallKey, updatedBy: oid(actor.userId), ...(byAdmin ? { confirmed: true } : {}) }, $inc: { version: 1 } },
  );
  if (res.matchedCount !== 1) throw conflict();
  if (changed.length) await flagStallChange(eventId, companyId, existing, input, changed.join("; "));
  return { stall: { ...existing, ...input, stallKey, version: existing.version + 1 } as StallDoc, changed };
}

async function flagStallChange(eventId: Types.ObjectId, companyId: Types.ObjectId, before: StallDoc, after: { scheme: Scheme; areaSqm: number }, summary: string) {
  const subs = await ModuleSubmission.find({ eventId, companyId, module: { $in: STALL_DEPENDENT_MODULES }, status: { $ne: "not_started" } }).lean();
  const now = new Date();
  const applicabilityChanged = before.scheme !== after.scheme && (isBare(before.scheme) !== isBare(after.scheme));
  for (const s of subs) {
    const flags: { code: string; message: string; at: Date; acknowledged: boolean }[] = [];
    if (applicabilityChanged && (s.module === "fascia" || s.module === "design")) {
      flags.push({ code: "applicability_changed", message: `Scheme changed (${summary}). This form's applicability changed; its history is kept.`, at: now, acknowledged: false });
    } else {
      flags.push({ code: "affected_by_stall_change", message: `Stall details changed: ${summary}. Review this submission.`, at: now, acknowledged: false });
    }
    if (s.module === "badges") {
      const stall = await Stall.findOne({ eventId, companyId }).lean<StallDoc>();
      const cap = badgeCap(after.areaSqm, stall?.badgeOverride ?? null);
      const persons = ((s.submitted as { persons?: unknown[] } | null)?.persons ?? []).length;
      if (persons > cap) flags.push({ code: "over_badge_cap", message: `${persons} badges submitted but entitlement is now ${cap}.`, at: now, acknowledged: false });
    }
    await ModuleSubmission.updateOne({ _id: s._id }, { $push: { flags: { $each: flags } }, ...(s.module === "design" ? { $set: { technicalReview: null, ...(s.status === "approved" ? { status: "submitted", review: null } : {}) }, $inc: { version: 1 } } : {}) });
  }
}

export async function saveStall(actor: Actor, input: StallInput & { companyId?: string; expectedVersion?: number }) {
  const companyId = resolveCompanyId(actor, input.companyId);
  const eventId = oid(actor.eventId);
  const parsed = stallSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const byAdmin = isAdmin(actor);
  const company = await Company.findOne({ _id: companyId, eventId }).lean<CompanyDoc>();
  if (!company) throw notFound();
  if (company.status === "cancelled" && !byAdmin) throw forbidden();
  const { stall, changed } = await upsertStallInternal(eventId, companyId, { ...parsed.data, zone: parsed.data.zone ?? "" }, actor, byAdmin, input.expectedVersion);
  await audit(actor, "stall.saved", { type: "stall", id: stall._id, companyId }, { changed, byAdmin });
  if (changed.length) {
    if (byAdmin) {
      await notifyCompany(eventId, companyId, {
        title: "Your stall details were corrected",
        body: `The organizer updated your stall details (${changed.join("; ")}). Please review affected forms.`,
        link: "/portal/profile",
        key: `stall-admin:${companyId}:${stall.version}`,
      });
    } else {
      await notifyAdmins(eventId, {
        title: `Stall details changed – ${company.displayName || company.legalName}`,
        body: changed.join("; "),
        link: `/admin/exhibitors/${companyId}`,
        key: `stall-exh:${companyId}:${stall.version}`,
        email: false,
      });
    }
  }
  return stall;
}

export async function setStallAdminFields(
  actor: Actor,
  companyId: string,
  input: { badgeOverride?: number | null; shellAllocation?: ShellAllocation | null; confirmed?: boolean; expectedVersion?: number },
) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const cid = oid(companyId);
  const stall = await Stall.findOne({ eventId, companyId: cid }).lean<StallDoc>();
  if (!stall) throw badRequest("Enter stall details first.");
  const set: Record<string, unknown> = {};
  if (input.badgeOverride !== undefined) {
    if (input.badgeOverride !== null && (!Number.isInteger(input.badgeOverride) || input.badgeOverride < 0 || input.badgeOverride > 500)) {
      throw invalid([{ path: "badgeOverride", message: "Enter a whole number between 0 and 500, or clear it." }]);
    }
    set.badgeOverride = input.badgeOverride;
  }
  if (input.shellAllocation !== undefined) {
    const a = input.shellAllocation;
    if (a && Object.values(a).some((v) => !Number.isInteger(v) || v < 0 || v > 100)) throw invalid([{ path: "shellAllocation", message: "Quantities must be whole numbers 0–100." }]);
    set.shellAllocation = a;
  }
  if (input.confirmed !== undefined) set.confirmed = input.confirmed;
  const updated = await Stall.updateOne({ _id: stall._id, ...(input.expectedVersion !== undefined ? { version: input.expectedVersion } : {}) }, { $set: { ...set, updatedBy: oid(actor.userId) }, $inc: { version: 1 } });
  if (updated.matchedCount !== 1) throw conflict("Stall settings changed. Reload and try again.");
  await audit(actor, "stall.admin_fields", { type: "stall", id: stall._id, companyId: cid }, set);
}

export async function acknowledgeFlags(actor: Actor, companyId: string, module: ModuleKey) {
  assertAdmin(actor);
  await ModuleSubmission.updateOne(
    { eventId: oid(actor.eventId), companyId: oid(companyId), module },
    { $set: { "flags.$[f].acknowledged": true } },
    { arrayFilters: [{ "f.acknowledged": false }] },
  );
  await audit(actor, "submission.flags_acknowledged", { type: "module", id: module, companyId });
}

export async function setMarketingConsent(actor: Actor, granted: boolean) {
  if (actor.role !== "exhibitor") throw forbidden("Only the exhibitor can give or withdraw marketing consent.");
  const companyId = resolveCompanyId(actor);
  const now = new Date();
  await Company.updateOne(
    { _id: companyId, eventId: oid(actor.eventId) },
    granted
      ? { $set: { "marketing.publishConsent": true, "marketing.consentAt": now, "marketing.withdrawnAt": null } }
      : { $set: { "marketing.publishConsent": false, "marketing.withdrawnAt": now } },
  );
  await audit(actor, granted ? "marketing.consent_given" : "marketing.consent_withdrawn", { type: "company", id: companyId, companyId });
}

export async function setCommsOptOut(actor: Actor, optOut: boolean) {
  if (actor.role !== "exhibitor") throw forbidden();
  const companyId = resolveCompanyId(actor);
  await Company.updateOne(
    { _id: companyId, eventId: oid(actor.eventId) },
    { $set: { "marketing.commsOptOut": optOut, "marketing.commsOptOutAt": optOut ? new Date() : null } },
  );
  await audit(actor, optOut ? "marketing.comms_opt_out" : "marketing.comms_opt_in", { type: "company", id: companyId, companyId });
}
