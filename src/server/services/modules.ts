import { Types } from "mongoose";
import {
  Approval,
  CatalogueItem,
  Clearance,
  Company,
  FormUnlock,
  ModuleSubmission,
  Revision,
  Stall,
  type CatalogueItemDoc,
  type ClearanceDoc,
  type CompanyDoc,
  type EventConfigDoc,
  type FormUnlockDoc,
  type ModuleSubmissionDoc,
  type RevisionDoc,
  type StallDoc,
  type SubmissionFlag,
} from "@/server/models";
import { assertAdmin, isAdmin, oid, resolveCompanyId, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { furnitureSubmissionCount, furnitureSubmissionsRemaining, FURNITURE_REVISION_LIMIT_MESSAGE } from "@/lib/furniture-revision-limit";
import { possessionIsApproved } from "@/lib/clearance-state";
import { badRequest, conflict, forbidden, invalid, locked, notFound } from "@/server/errors";
import { MODULE_LABELS, MODULE_PATHS, isBare, type ModuleKey, type SubmissionStatus } from "@/lib/constants";
import {
  emptyModuleData,
  parseDraft,
  validateSubmit,
  type CatalogueData,
  type DesignData,
  type FieldError,
  type FurnitureData,
  type MachineryData,
  type ModuleDataMap,
  type PowerData,
} from "@/lib/schemas";
import { currencyForCountry, selectedRate } from "@/lib/currency";
import { badgeCap, computeFurnitureTotals, computePowerTotals, needsTechnicalReview } from "@/lib/calc";
import { getConfig } from "./event";
import { assertAssetsOwned } from "./assets";
import { notifyAdmins, notifyCompany, notifyDepartment } from "./notify";

export type Applicability = "applicable" | "not_applicable" | "needs_stall";

export const NOT_REQUIRED_MODULES: ModuleKey[] = ["furniture", "power", "machinery"];

export function applicability(module: ModuleKey, stall: Pick<StallDoc, "scheme"> | null): Applicability {
  switch (module) {
    case "fascia":
      if (!stall) return "needs_stall";
      return stall.scheme === "indoor_shell" ? "applicable" : "not_applicable";
    case "design":
      if (!stall) return "needs_stall";
      return isBare(stall.scheme) ? "applicable" : "not_applicable";
    case "badges":
    case "possession":
      return stall ? "applicable" : "needs_stall";
    default:
      return "applicable";
  }
}

/** Modules whose submissions need an organizer decision. Machinery no longer does (Live Demonstration removed in Phase 2). */
export const APPROVAL_MODULES: ModuleKey[] = ["design", "possession"];

export function requiresApproval(module: ModuleKey, _data?: unknown): boolean {
  return APPROVAL_MODULES.includes(module);
}

export async function activeUnlock(eventId: Types.ObjectId, companyId: Types.ObjectId, module: ModuleKey, now = new Date()) {
  return FormUnlock.findOne({ eventId, companyId, module, revokedAt: null, expiresAt: { $gt: now } }).sort({ expiresAt: -1 }).lean<FormUnlockDoc>();
}

export interface LockState {
  deadline: Date | null;
  deadlinePassed: boolean;
  locked: boolean;
  unlock: FormUnlockDoc | null;
}

export async function lockState(config: EventConfigDoc, eventId: Types.ObjectId, companyId: Types.ObjectId, module: ModuleKey, now = new Date()): Promise<LockState> {
  const deadline = config.deadlines?.[module] ?? null;
  const deadlinePassed = !!deadline && now > new Date(deadline);
  if (!deadlinePassed) return { deadline, deadlinePassed, locked: false, unlock: null };
  const unlock = await activeUnlock(eventId, companyId, module, now);
  return { deadline, deadlinePassed, locked: !unlock, unlock };
}

const DONE: SubmissionStatus[] = ["submitted", "not_required", "approved"];

export function isOverdue(status: SubmissionStatus, lock: Pick<LockState, "deadlinePassed">): boolean {
  return lock.deadlinePassed && !DONE.includes(status);
}

// ---------------------------------------------------------------------------
// Context loading
// ---------------------------------------------------------------------------

interface Ctx {
  eventId: Types.ObjectId;
  companyId: Types.ObjectId;
  company: CompanyDoc;
  stall: StallDoc | null;
  config: EventConfigDoc;
}

async function loadCtx(actor: Actor, companyIdInput?: string | null): Promise<Ctx> {
  const companyId = resolveCompanyId(actor, companyIdInput);
  const eventId = oid(actor.eventId);
  const [company, stall, config] = await Promise.all([
    Company.findOne({ _id: companyId, eventId }).lean<CompanyDoc>(),
    Stall.findOne({ eventId, companyId }).lean<StallDoc>(),
    getConfig(eventId),
  ]);
  if (!company) throw notFound("Company not found.");
  if (company.status === "cancelled" && !isAdmin(actor)) throw forbidden("This participation has been cancelled.");
  return { eventId, companyId, company, stall, config };
}

function assertApplicable(module: ModuleKey, stall: StallDoc | null) {
  const a = applicability(module, stall);
  if (a === "needs_stall") throw badRequest("Enter your stall details in your profile first.");
  if (a === "not_applicable") throw forbidden(`${MODULE_LABELS[module]} does not apply to your stall scheme.`);
}

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------

export interface ModuleView<K extends ModuleKey = ModuleKey> {
  module: K;
  companyId: string;
  applicability: Applicability;
  status: SubmissionStatus;
  data: ModuleDataMap[K];
  submitted: ModuleDataMap[K] | null;
  totals: Record<string, unknown> | null;
  revision: number;
  version: number;
  submittedAt: string | null;
  draftSavedAt: string | null;
  hasUnsubmittedChanges: boolean;
  requiresApproval: boolean;
  technicalVerified?: boolean;
  review: { revision: number; decision: string; reason: string; byName: string; at: string } | null;
  flags: SubmissionFlag[];
  lock: { deadline: string | null; deadlinePassed: boolean; locked: boolean; unlockExpiresAt: string | null };
  overdue: boolean;
  allowNotRequired: boolean;
  furnitureSubmissionsRemaining?: number;
}

function stable(v: unknown): string {
  return JSON.stringify(v, (_k, val) => (val && typeof val === "object" && !Array.isArray(val) ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => a.localeCompare(b))) : val));
}

/** Canonical form used only to decide whether a draft differs from the submitted revision. */
function comparable(module: ModuleKey, data: unknown): unknown {
  if (module === "furniture" && data && typeof data === "object") {
    const lines = ((data as FurnitureData).lines ?? []).filter((l) => l.qty > 0).sort((a, b) => a.itemId.localeCompare(b.itemId));
    return { lines };
  }
  if (module === "badges" && data && typeof data === "object") {
    return { persons: ((data as { persons?: { name: string; designation: string }[] }).persons ?? []).filter((p) => p.name.trim() || p.designation.trim()) };
  }
  return data;
}

function stripStamps(module: ModuleKey, data: unknown): unknown {
  if (module === "design" && data && typeof data === "object") {
    const { declaration: _d, ...rest } = data as Record<string, unknown>;
    return rest;
  }
  return data;
}

// Existing furniture submissions predate the counter. Infer their usage from
// immutable organizer edits, then persist the counter with the next revision CAS.
async function furnitureCount(sub: Pick<ModuleSubmissionDoc, "_id" | "revision" | "furnitureExhibitorSubmissions"> | null): Promise<number> {
  if (!sub || !sub.revision) return 0;
  const stored = sub.furnitureExhibitorSubmissions;
  if (typeof stored === "number" && Number.isInteger(stored) && stored >= 0) return stored;
  const organizerEdits = await Revision.countDocuments({ subjectType: "module", subjectId: sub._id, revision: { $lte: sub.revision }, action: "admin_edit" });
  return furnitureSubmissionCount(sub.revision, stored, organizerEdits);
}

async function assertFurnitureAllowance(module: ModuleKey, sub: Pick<ModuleSubmissionDoc, "_id" | "revision" | "furnitureExhibitorSubmissions"> | null) {
  if (module === "furniture" && furnitureSubmissionsRemaining(await furnitureCount(sub)) === 0) throw locked(FURNITURE_REVISION_LIMIT_MESSAGE);
}

export async function getModuleView<K extends ModuleKey>(actor: Actor, module: K, companyIdInput?: string | null): Promise<ModuleView<K>> {
  const ctx = await loadCtx(actor, companyIdInput);
  const [sub, lock] = await Promise.all([
    ModuleSubmission.findOne({ eventId: ctx.eventId, companyId: ctx.companyId, module }).lean<ModuleSubmissionDoc>(),
    lockState(ctx.config, ctx.eventId, ctx.companyId, module),
  ]);
  const payment = module === "possession" && sub?.status === "approved" ? await Clearance.findOne({ eventId: ctx.eventId, companyId: ctx.companyId }).lean<ClearanceDoc>() : null;
  const stalePossession = module === "possession" && sub?.status === "approved" && !possessionIsApproved(payment, sub);
  const status: SubmissionStatus = stalePossession ? "submitted" : sub?.status ?? "not_started";
  const parse = (raw: unknown) => {
    const r = parseDraft(module, raw ?? {});
    return r.ok ? r.data : emptyModuleData(module);
  };
  const furnitureRemaining = module === "furniture" ? furnitureSubmissionsRemaining(await furnitureCount(sub)) : undefined;
  const furnitureFinal = actor.role === "exhibitor" && furnitureRemaining === 0;
  const data = parse(furnitureFinal ? (sub?.submitted ?? {}) : (sub?.draft ?? sub?.submitted ?? {}));
  const submitted = sub?.submitted ? (parse(stripStamps(module, sub.submitted)) as ModuleDataMap[K]) : null;
  const draftCmp = sub?.draft ? stable(comparable(module, parse(sub.draft))) : null;
  const hasUnsubmittedChanges =
    !furnitureFinal && draftCmp !== null && !!sub?.submittedAt
      ? draftCmp !== stable(comparable(module, status === "not_required" ? emptyModuleData(module) : submitted))
      : false;
  return {
    module,
    companyId: ctx.companyId.toString(),
    applicability: applicability(module, ctx.stall),
    status,
    data: data as ModuleDataMap[K],
    submitted,
    totals: (sub?.totals as Record<string, unknown>) ?? null,
    revision: sub?.revision ?? 0,
    version: sub?.version ?? 0,
    technicalVerified: module === "design" && sub?.technicalReview?.decision === "approved" && sub.technicalReview.revision === sub.revision,
    submittedAt: sub?.submittedAt?.toISOString() ?? null,
    draftSavedAt: sub?.draftSavedAt?.toISOString() ?? null,
    hasUnsubmittedChanges,
    requiresApproval: requiresApproval(module, sub?.submitted ?? data),
    review: !stalePossession && sub?.review ? { revision: sub.review.revision, decision: sub.review.decision, reason: sub.review.reason, byName: sub.review.byName, at: sub.review.at.toISOString() } : null,
    flags: (sub?.flags ?? []).map((f) => ({ ...f, at: f.at })),
    lock: { deadline: lock.deadline ? new Date(lock.deadline).toISOString() : null, deadlinePassed: lock.deadlinePassed, locked: lock.locked, unlockExpiresAt: lock.unlock?.expiresAt.toISOString() ?? null },
    overdue: isOverdue(status, lock),
    allowNotRequired: NOT_REQUIRED_MODULES.includes(module),
    ...(module === "furniture" ? { furnitureSubmissionsRemaining: furnitureRemaining } : {}),
  };
}

// ---------------------------------------------------------------------------
// Drafts (exhibitor autosave)
// ---------------------------------------------------------------------------

async function sanitizeDraftForSave<K extends ModuleKey>(module: K, data: ModuleDataMap[K], ctx: Ctx): Promise<ModuleDataMap[K]> {
  if (module === "design") {
    const d = data as DesignData;
    const current = ctx.config.terms.design.version;
    if (d.declarationAccepted && d.declarationTermsVersion !== current) return { ...d, declarationAccepted: false, declarationTermsVersion: "" } as ModuleDataMap[K];
    if (!d.declarationAccepted) return { ...d, declarationTermsVersion: "" } as ModuleDataMap[K];
  }
  return data;
}

export async function saveDraft<K extends ModuleKey>(actor: Actor, module: K, rawData: unknown, expectedVersion: number) {
  if (actor.role !== "exhibitor") throw forbidden("Admins edit submissions with the admin edit action.");
  const ctx = await loadCtx(actor);
  assertApplicable(module, ctx.stall);
  const lock = await lockState(ctx.config, ctx.eventId, ctx.companyId, module);
  if (lock.locked) throw locked();
  const parsed = parseDraft(module, rawData);
  if (!parsed.ok) throw invalid(parsed.errors);
  const data = await sanitizeDraftForSave(module, parsed.data, ctx);
  const now = new Date();
  // A version-zero placeholder may already exist (e.g. after an unlock or review setup).
  // Only create when absent; otherwise use the same compare-and-swap as later saves.
  const current = await ModuleSubmission.findOne({ eventId: ctx.eventId, companyId: ctx.companyId, module }, { status: 1, version: 1, revision: 1, furnitureExhibitorSubmissions: 1 }).lean();
  await assertFurnitureAllowance(module, current);
  if (!current && expectedVersion === 0) {
    try {
      const doc = await ModuleSubmission.create({
        eventId: ctx.eventId,
        companyId: ctx.companyId,
        module,
        status: "draft",
        draft: data,
        draftSavedAt: now,
        version: 1,
        lastActorRole: actor.role,
      });
      return { version: doc.version, savedAt: now.toISOString(), data };
    } catch (e) {
      if (e && typeof e === "object" && "code" in e && (e as { code: number }).code === 11000) throw conflict();
      throw e;
    }
  }
  if (!current) throw conflict();
  const res = await ModuleSubmission.updateOne(
    { _id: current._id, version: expectedVersion },
    { $set: { draft: data, draftSavedAt: now, lastActorRole: actor.role, ...(current.status === "not_started" ? { status: "draft" } : {}) }, $inc: { version: 1 } },
  );
  if (res.matchedCount !== 1) throw conflict();
  return { version: expectedVersion + 1, savedAt: now.toISOString(), data };
}

// ---------------------------------------------------------------------------
// Submit-time preparation: validation, server checks, rate snapshots
// ---------------------------------------------------------------------------

interface Prepared {
  data: Record<string, unknown>;
  totals: Record<string, unknown> | null;
  flags: SubmissionFlag[];
}

async function prepareSubmission<K extends ModuleKey>(module: K, data: ModuleDataMap[K], ctx: Ctx, actor: Actor, opts: { byAdmin: boolean; previousSubmitted: Record<string, unknown> | null }): Promise<Prepared> {
  const cap = badgeCap(ctx.stall?.areaSqm, ctx.stall?.badgeOverride ?? null);
  const errors: FieldError[] = validateSubmit(module, data, { scheme: ctx.stall?.scheme ?? null, badgeCap: cap, indoorMaxHeightFeet: ctx.config.indoorMaxHeightFeet });
  if (module === "design" && opts.byAdmin) {
    // Admins cannot accept the declaration on the exhibitor's behalf; the existing declaration is retained.
    const idx = errors.findIndex((e) => e.path === "declarationAccepted");
    if (idx >= 0) errors.splice(idx, 1);
  }
  if (errors.length) throw invalid(errors);
  const flags: SubmissionFlag[] = [];
  let totals: Record<string, unknown> | null = null;
  let out: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  const now = new Date();
  const currency = currencyForCountry(ctx.company.country);

  if (module === "furniture") {
    const d = data as FurnitureData;
    const lines = d.lines.filter((l) => l.qty > 0);
    const items = await CatalogueItem.find({ eventId: ctx.eventId, _id: { $in: lines.map((l) => oid(l.itemId)) } }).lean<CatalogueItemDoc[]>();
    const byId = new Map(items.map((i) => [i._id.toString(), i]));
    const priced = lines.map((l) => {
      const item = byId.get(l.itemId);
      if (!item) throw invalid([{ path: "lines", message: "An item in your order no longer exists. Remove it and submit again." }]);
      if (!item.enabled && !opts.byAdmin) throw invalid([{ path: "lines", message: `${item.name} is no longer available. Remove it and submit again.` }]);
      const rate = selectedRate(item.unitPricePaise, item.unitPriceCents, currency);
      if (rate === null) throw invalid([{ path: "lines", message: `USD price for ${item.name} is not configured.` }]);
      return { itemId: l.itemId, name: item.name, unitPricePaise: rate, qty: l.qty };
    });
    totals = { ...computeFurnitureTotals(priced, ctx.config.gstBps), currency, snapshotAt: now.toISOString() } as unknown as Record<string, unknown>;
    out = { lines };
  }
  if (module === "power") {
    const single = selectedRate(ctx.config.power.singlePhasePaisePerKw, ctx.config.power.singlePhaseCentsPerKw, currency);
    const three = selectedRate(ctx.config.power.threePhasePaisePerKw, ctx.config.power.threePhaseCentsPerKw, currency);
    if (single === null || three === null) throw invalid([{ path: "single", message: "USD power rates are not configured. Contact the organizer." }]);
    totals = { ...computePowerTotals(data as PowerData, { singlePhasePaisePerKw: single, threePhasePaisePerKw: three }, ctx.config.gstBps), currency, snapshotAt: now.toISOString() } as unknown as Record<string, unknown>;
  }
  if (module === "catalogue") {
    const d = data as CatalogueData;
    await assertAssetsOwned(ctx.eventId, ctx.companyId, [
      { id: d.logoAssetId, kind: "logo" },
      { id: d.brochureAssetId, kind: "brochure" },
      { id: d.videoAssetId, kind: "video" },
      ...d.productPhotoAssetIds.map((id) => ({ id, kind: "product_photo" as const })),
    ]);
  }
  if (module === "design") {
    const d = data as DesignData;
    if (!opts.byAdmin && currency === "USD" && ctx.config.depositCents == null) throw badRequest("USD security deposit is not configured. Contact the organizer.");
    await assertAssetsOwned(ctx.eventId, ctx.companyId, [{ id: d.designPdfAssetId, kind: "design_pdf" }]);
    if (opts.byAdmin) {
      const prev = opts.previousSubmitted?.declaration;
      if (!prev) throw badRequest("The exhibitor has not accepted the fabrication declaration yet; admins cannot accept it on their behalf.");
      out = { ...out, declarationAccepted: true, declaration: prev };
    } else {
      const terms = ctx.config.terms.design;
      if (d.declarationTermsVersion !== terms.version) throw invalid([{ path: "declarationAccepted", message: "The declaration was updated. Please read it and accept again." }]);
      out = {
        ...out,
        declaration: { termsVersion: terms.version, acceptedAt: now.toISOString(), userId: actor.userId, userEmail: actor.email, companyId: ctx.companyId.toString() },
      };
    }
    if (ctx.stall?.scheme === "outdoor_bare") {
      flags.push({ code: "technical_review", message: `Outdoor stand height ${d.heightFeet} ft – subject to organizer approval.`, at: now, acknowledged: false });
    }
  }
  if (module === "machinery") {
    const d = data as MachineryData;
    d.items.forEach((it) => {
      if (needsTechnicalReview({ placement: it.placement, height: Number(it.height), dimensionUnit: it.dimensionUnit })) {
        flags.push({ code: "technical_review", message: `Indoor item "${it.name}" is taller than 3 m – technical review required.`, at: now, acknowledged: false });
      }
    });
  }
  return { data: out, totals, flags };
}

async function writeRevision(
  sub: ModuleSubmissionDoc,
  ctx: Ctx,
  actor: Actor,
  action: "submitted" | "not_required" | "admin_edit",
  prepared: { data: Record<string, unknown> | null; totals: Record<string, unknown> | null; flags: SubmissionFlag[] },
  newStatus: SubmissionStatus,
  reason = "",
) {
  const furnitureCountBefore = sub.module === "furniture" ? await furnitureCount(sub) : undefined;
  if (furnitureCountBefore !== undefined && actor.role === "exhibitor" && furnitureSubmissionsRemaining(furnitureCountBefore) === 0) throw locked(FURNITURE_REVISION_LIMIT_MESSAGE);
  const revision = sub.revision + 1;
  const now = new Date();
  // Approval-required modules return to "awaiting approval" on every new revision (approval binds revision).
  const keepFlags = (sub.flags ?? []).filter((f) => f.code !== "technical_review");
  const res = await ModuleSubmission.updateOne(
    { _id: sub._id, version: sub.version },
    {
      $set: {
        status: newStatus,
        submitted: prepared.data,
        totals: prepared.totals,
        revision,
        ...(furnitureCountBefore !== undefined ? { furnitureExhibitorSubmissions: furnitureCountBefore + (actor.role === "exhibitor" ? 1 : 0) } : {}),
        submittedAt: now,
        firstSubmittedAt: sub.firstSubmittedAt ?? now,
        review: null,
        technicalReview: null,
        flags: [...keepFlags, ...prepared.flags],
        lastActorRole: actor.role,
        ...(action === "admin_edit" ? { draft: prepared.data } : {}),
        ...(action === "not_required" ? { draft: null, draftSavedAt: null } : {}),
      },
      $inc: { version: 1 },
    },
  );
  if (res.matchedCount !== 1) throw conflict();
  try {
    await Revision.create({
      eventId: ctx.eventId,
      companyId: ctx.companyId,
      subjectType: "module",
      subjectId: sub._id,
      module: sub.module,
      revision,
      action,
      data: prepared.data,
      totals: prepared.totals,
      reason,
      actorId: oid(actor.userId),
      actorRole: actor.role,
      actorName: actor.name,
    });
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && (e as { code: number }).code === 11000) throw conflict();
    throw e;
  }
  return { revision, version: sub.version + 1, ...(furnitureCountBefore !== undefined ? { furnitureSubmissionsRemaining: furnitureSubmissionsRemaining(furnitureCountBefore + (actor.role === "exhibitor" ? 1 : 0)) } : {}) };
}

async function loadOrCreateSub(ctx: Ctx, module: ModuleKey, actor: Actor): Promise<ModuleSubmissionDoc> {
  const sub = await ModuleSubmission.findOneAndUpdate(
    { eventId: ctx.eventId, companyId: ctx.companyId, module },
    { $setOnInsert: { status: "not_started", version: 0, revision: 0, lastActorRole: actor.role } },
    { upsert: true, returnDocument: "after" },
  ).lean<ModuleSubmissionDoc>();
  return sub!;
}

export async function submitModule<K extends ModuleKey>(actor: Actor, module: K, expectedVersion: number) {
  if (actor.role !== "exhibitor") throw forbidden();
  const ctx = await loadCtx(actor);
  assertApplicable(module, ctx.stall);
  const lock = await lockState(ctx.config, ctx.eventId, ctx.companyId, module);
  if (lock.locked) throw locked();
  const sub = await ModuleSubmission.findOne({ eventId: ctx.eventId, companyId: ctx.companyId, module }).lean<ModuleSubmissionDoc>();
  if (!sub || sub.version !== expectedVersion) throw conflict();
  await assertFurnitureAllowance(module, sub);
  if (!sub.draft) throw badRequest("Nothing to submit – make a change first.");
  const parsed = parseDraft(module, sub.draft);
  if (!parsed.ok) throw invalid(parsed.errors);
  const prepared = await prepareSubmission(module, parsed.data, ctx, actor, { byAdmin: false, previousSubmitted: sub.submitted });
  const result = await writeRevision(sub, ctx, actor, "submitted", prepared, "submitted");
  const { revision } = result;
  await audit(actor, "module.submitted", { type: "module", id: sub._id, companyId: ctx.companyId }, { module, revision });
  const name = ctx.company.displayName || ctx.company.legalName;
  const needsApproval = requiresApproval(module, prepared.data);
  if (module === "design") await notifyDepartment(ctx.eventId, "technical", { title: "Stall design ready for review", body: name + " submitted a stall design.", link: "/department", key: `technical-submitted:${sub._id}:${revision}` });
  await notifyAdmins(ctx.eventId, {
    title: revision > 1 ? `Revised: ${MODULE_LABELS[module]} – ${name}` : `${needsApproval ? "Approval needed" : "Submitted"}: ${MODULE_LABELS[module]} – ${name}`,
    body: revision > 1 ? `${name} submitted revision ${revision} of ${MODULE_LABELS[module]}.` : `${name} submitted ${MODULE_LABELS[module]}.`,
    link: `/admin/exhibitors/${ctx.companyId}/${MODULE_PATHS[module]}`,
    key: `module-submitted:${sub._id}:${revision}`,
    email: module !== "design" && (revision > 1 || needsApproval),
  });
  return result;
}

export async function markNotRequired(actor: Actor, module: ModuleKey, expectedVersion: number) {
  if (actor.role !== "exhibitor") throw forbidden();
  if (!NOT_REQUIRED_MODULES.includes(module)) throw badRequest("This form cannot be marked Not Required.");
  const ctx = await loadCtx(actor);
  assertApplicable(module, ctx.stall);
  const lock = await lockState(ctx.config, ctx.eventId, ctx.companyId, module);
  if (lock.locked) throw locked();
  const sub = await loadOrCreateSub(ctx, module, actor);
  if (sub.version !== expectedVersion) throw conflict();
  await assertFurnitureAllowance(module, sub);
  if (sub.status === "not_required" && !sub.draft) return { revision: sub.revision, version: sub.version, ...(module === "furniture" ? { furnitureSubmissionsRemaining: furnitureSubmissionsRemaining(await furnitureCount(sub)) } : {}) };
  const empty = emptyModuleData(module) as Record<string, unknown>;
  const currency = currencyForCountry(ctx.company.country);
  const totals =
    module === "furniture"
      ? ({ ...computeFurnitureTotals([], ctx.config.gstBps), currency } as unknown as Record<string, unknown>)
      : module === "power"
        ? ({ ...computePowerTotals({}, { singlePhasePaisePerKw: selectedRate(ctx.config.power.singlePhasePaisePerKw, ctx.config.power.singlePhaseCentsPerKw, currency) ?? 0, threePhasePaisePerKw: selectedRate(ctx.config.power.threePhasePaisePerKw, ctx.config.power.threePhaseCentsPerKw, currency) ?? 0 }, ctx.config.gstBps), currency } as unknown as Record<string, unknown>)
        : null;
  const result = await writeRevision(sub, ctx, actor, "not_required", { data: empty, totals, flags: [] }, "not_required");
  const { revision } = result;
  await audit(actor, "module.not_required", { type: "module", id: sub._id, companyId: ctx.companyId }, { module, revision });
  if (revision > 1) {
    const name = ctx.company.displayName || ctx.company.legalName;
    await notifyAdmins(ctx.eventId, {
      title: `Revised to Not Required: ${MODULE_LABELS[module]} – ${name}`,
      body: `${name} changed ${MODULE_LABELS[module]} to Not Required (revision ${revision}).`,
      link: `/admin/exhibitors/${ctx.companyId}/${MODULE_PATHS[module]}`,
      key: `module-submitted:${sub._id}:${revision}`,
    });
  }
  return result;
}

/** Admin edit: bypasses deadlines, records a revision with reason, resets approvals and alerts the exhibitor. */
export async function adminEditModule<K extends ModuleKey>(actor: Actor, module: K, companyId: string, rawData: unknown, expectedVersion: number, reason: string) {
  assertAdmin(actor);
  if (!reason?.trim()) throw invalid([{ path: "reason", message: "A reason is required for admin edits." }]);
  const ctx = await loadCtx(actor, companyId);
  assertApplicable(module, ctx.stall);
  const sub = await loadOrCreateSub(ctx, module, actor);
  if (sub.version !== expectedVersion) throw conflict();
  const parsed = parseDraft(module, rawData);
  if (!parsed.ok) throw invalid(parsed.errors);
  const prepared = await prepareSubmission(module, parsed.data, ctx, actor, { byAdmin: true, previousSubmitted: sub.submitted });
  const { revision, version } = await writeRevision(sub, ctx, actor, "admin_edit", prepared, "submitted", reason.trim());
  await audit(actor, "module.admin_edit", { type: "module", id: sub._id, companyId: ctx.companyId }, { module, revision, reason });
  if (module === "design") await notifyDepartment(ctx.eventId, "technical", { title: "Revised stall design ready for review", body: (ctx.company.displayName || ctx.company.legalName) + " design updated by admin.", link: "/department", key: `technical-admin-edit:${sub._id}:${revision}` });
  await notifyCompany(ctx.eventId, ctx.companyId, {
    title: `${MODULE_LABELS[module]} updated by the organizer`,
    body: `The organizer edited your ${MODULE_LABELS[module]} (revision ${revision}). Reason: ${reason.trim()}`,
    link: `/portal/${MODULE_PATHS[module]}`,
    key: `module-admin-edit:${sub._id}:${revision}`,
  });
  return { revision, version };
}

// ---------------------------------------------------------------------------
// Review (approval bound to revision)
// ---------------------------------------------------------------------------

export async function reviewModule(
  actor: Actor,
  module: ModuleKey,
  companyId: string,
  decision: "approved" | "changes_requested" | "rejected",
  revision: number,
  reason: string,
) {
  assertAdmin(actor);
  const ctx = await loadCtx(actor, companyId);
  const sub = await ModuleSubmission.findOne({ eventId: ctx.eventId, companyId: ctx.companyId, module }).lean<ModuleSubmissionDoc>();
  if (!sub || !sub.submitted || sub.status === "not_required") throw badRequest("There is no submission to review.");
  if (!requiresApproval(module, sub.submitted)) throw badRequest("This submission does not need approval.");
  if (sub.revision !== revision) throw conflict("A newer revision was submitted. Review the latest revision.");
  if (decision !== "approved" && !reason.trim()) throw invalid([{ path: "reason", message: "Give a reason so the exhibitor knows what to change." }]);
  if (module === "design" && decision === "approved") assertApplicable(module, ctx.stall);
  // Admin approval also serves as direct technical review when department staff are unavailable.
  const directDesignApproval = module === "design" && decision === "approved" && sub.status !== "approved" && (sub.technicalReview?.decision !== "approved" || sub.technicalReview.revision !== revision);
  const reviewStartedAt = new Date();
  let possessionAlreadyValid = false;
  if (module === "possession" && decision === "approved") {
    const clearance = await Clearance.findOne({ eventId: ctx.eventId, companyId: ctx.companyId }).lean<ClearanceDoc>();
    if (!clearance?.fullPayment?.value) throw badRequest("Confirm full payment before authorizing possession.");
    possessionAlreadyValid = possessionIsApproved(clearance, sub);
    if (ctx.stall && isBare(ctx.stall.scheme)) {
      const design = await ModuleSubmission.findOne({ eventId: ctx.eventId, companyId: ctx.companyId, module: "design" }, { status: 1 }).lean();
      if (design?.status !== "approved") throw badRequest("The stall design must be approved before possession can be authorized.");
    }
  }
  const now = new Date();
  // Preserve the issuance when an identical possession revision is reconfirmed.
  const issuedAt = module === "possession" && decision === "approved" && possessionAlreadyValid && sub.review?.revision === revision
    ? sub.review.at ?? now : module === "possession" && decision === "approved" ? reviewStartedAt : now;
  const res = await ModuleSubmission.updateOne(
    { _id: sub._id, version: sub.version, revision },
    {
      $set: { status: decision, ...(module === "design" && decision !== "approved" ? { technicalReview: null } : {}), review: { revision, decision, reason: reason.trim(), by: oid(actor.userId), byName: actor.name, at: issuedAt } },
      $inc: { version: 1 },
    },
  );
  if (res.matchedCount !== 1) throw conflict();
  await Approval.create({
    eventId: ctx.eventId,
    companyId: ctx.companyId,
    subjectType: "module",
    subjectId: sub._id,
    module,
    revision,
    decision,
    reason: reason.trim(),
    actorId: oid(actor.userId),
    actorName: actor.name,
  });
  await audit(actor, `module.${decision}`, { type: "module", id: sub._id, companyId: ctx.companyId }, { module, revision, reason, ...(directDesignApproval ? { approvalPath: "direct_admin" } : {}) });
  const label = decision === "approved" ? "approved" : decision === "rejected" ? "rejected" : "needs changes";
  await notifyCompany(ctx.eventId, ctx.companyId, {
    title: `${MODULE_LABELS[module]} ${label}`,
    body: decision === "approved" ? `Your ${MODULE_LABELS[module]} (revision ${revision}) was approved.${module === "possession" ? " Your official PDF is attached and available in Downloads & Resources." : ""}` : `Your ${MODULE_LABELS[module]} (revision ${revision}) ${label}. Reason: ${reason.trim()}`,
    link: module === "possession" && decision === "approved" ? "/portal/downloads#official-documents" : `/portal/${MODULE_PATHS[module]}`,
    key: module === "possession" && decision === "approved" ? `module-review:${sub._id}:${revision}:${decision}:${issuedAt.getTime()}` : `module-review:${sub._id}:${revision}:${decision}`,
    ...(module === "possession" && decision === "approved" ? { documentKind: "possession" as const, documentIssuedAt: issuedAt } : {}),
  });
}

// ---------------------------------------------------------------------------
// Unlocks
// ---------------------------------------------------------------------------

export async function grantUnlock(actor: Actor, companyId: string, module: ModuleKey, reason: string, expiresAt: Date, options: { notify?: boolean } = {}) {
  assertAdmin(actor);
  if (!reason?.trim()) throw invalid([{ path: "reason", message: "Reason is required." }]);
  const now = Date.now();
  if (!(expiresAt instanceof Date) || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now) throw invalid([{ path: "expiresAt", message: "Expiry must be in the future." }]);
  if (expiresAt.getTime() - now > 30 * 86400_000) throw invalid([{ path: "expiresAt", message: "Unlocks can last at most 30 days." }]);
  const ctx = await loadCtx(actor, companyId);
  const doc = await FormUnlock.create({
    eventId: ctx.eventId,
    companyId: ctx.companyId,
    module,
    reason: reason.trim(),
    expiresAt,
    createdBy: oid(actor.userId),
    createdByName: actor.name,
  });
  await audit(actor, "module.unlocked", { type: "module", id: module, companyId: ctx.companyId }, { module, reason, expiresAt });
  if (options.notify !== false) await notifyCompany(ctx.eventId, ctx.companyId, {
    title: `${MODULE_LABELS[module]} unlocked`,
    body: `The organizer unlocked ${MODULE_LABELS[module]} until ${expiresAt.toISOString().replace("T", " ").slice(0, 16)} UTC. Reason: ${reason.trim()}`,
    link: `/portal/${MODULE_PATHS[module]}`,
    key: `unlock:${doc._id}`,
  });
  return doc.toObject();
}

export async function revokeUnlock(actor: Actor, unlockId: string) {
  assertAdmin(actor);
  const u = await FormUnlock.findOneAndUpdate(
    { _id: oid(unlockId), eventId: oid(actor.eventId), revokedAt: null },
    { $set: { revokedAt: new Date(), revokedBy: oid(actor.userId) } },
    { returnDocument: "after" },
  ).lean<FormUnlockDoc>();
  if (!u) throw notFound();
  await audit(actor, "module.unlock_revoked", { type: "module", id: u.module, companyId: u.companyId }, { unlockId });
}

export async function listUnlocks(actor: Actor, companyId: string) {
  assertAdmin(actor);
  return FormUnlock.find({ eventId: oid(actor.eventId), companyId: oid(companyId) }).sort({ createdAt: -1 }).limit(50).lean<FormUnlockDoc[]>();
}

export async function listRevisions(actor: Actor, module: ModuleKey, companyIdInput?: string | null) {
  const companyId = resolveCompanyId(actor, companyIdInput);
  const eventId = oid(actor.eventId);
  const sub = await ModuleSubmission.findOne({ eventId, companyId, module }, { _id: 1 }).lean();
  if (!sub) return [];
  return Revision.find({ subjectType: "module", subjectId: sub._id }).sort({ revision: -1 }).limit(100).lean<RevisionDoc[]>();
}

export async function listApprovals(actor: Actor, module: ModuleKey, companyIdInput?: string | null) {
  const companyId = resolveCompanyId(actor, companyIdInput);
  const sub = await ModuleSubmission.findOne({ eventId: oid(actor.eventId), companyId, module }, { _id: 1 }).lean();
  if (!sub) return [];
  return Approval.find({ subjectType: "module", subjectId: sub._id }).sort({ createdAt: -1 }).limit(50).lean();
}

export async function getSubmissionsForCompany(eventId: Types.ObjectId, companyId: Types.ObjectId) {
  return ModuleSubmission.find({ eventId, companyId }).lean<ModuleSubmissionDoc[]>();
}
