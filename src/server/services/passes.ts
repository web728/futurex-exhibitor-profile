import { createHmac } from "node:crypto";
import { Types } from "mongoose";
import { Approval, Clearance, Company, Counter, Event, Pass, Revision, Stall, type ClearanceDoc, type CompanyDoc, type EventDoc, type PassDoc, type StallDoc } from "@/server/models";
import { assertAdmin, isAdmin, oid, resolveCompanyId, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { exitIsReleased } from "@/lib/clearance-state";
import { badRequest, conflict, forbidden, invalid, notFound } from "@/server/errors";
import { PASS_TYPE_CODES, PASS_TYPE_LABELS, type PassType } from "@/lib/constants";
import { passDraftSchema, validatePassSubmit, type PassDraft } from "@/lib/schemas";
import { reconcilePassItems, type PassItem } from "@/lib/calc";
import { randomToken, safeEqualHex } from "@/server/security/crypto";
import { MAX_VEHICLE_PASSES, validVehiclePassQuantity, vehiclePassKey, vehicleInventory, type VehiclePassType } from "@/lib/vehicle-passes";
import { notifyAdmins, notifyCompany } from "./notify";

// ---------------------------------------------------------------------------
// Numbering & tokens
// ---------------------------------------------------------------------------

export async function nextPassNumber(event: Pick<EventDoc, "_id" | "passPrefix">, type: PassType): Promise<{ passNumber: string; seq: number }> {
  const code = PASS_TYPE_CODES[type];
  const c = await Counter.findOneAndUpdate({ _id: `${event._id.toString()}:${code}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }).lean();
  const seq = c!.seq;
  return { passNumber: `${event.passPrefix}-${code}-${String(seq).padStart(4, "0")}`, seq };
}

function signingSecret(): string {
  const s = process.env.PASS_QR_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET (or PASS_QR_SECRET) must be set to sign pass QR codes.");
  return s;
}

/** Deterministic QR token for the current approval; changes whenever the nonce or version changes. */
export function passToken(passId: string, version: number, nonce: string): string {
  return createHmac("sha256", signingSecret()).update(`${passId}|${version}|${nonce}`).digest("hex").slice(0, 40);
}

export function verificationPath(pass: Pick<PassDoc, "_id" | "passNumber" | "approvedVersion" | "verifyNonce">): string | null {
  if (!pass.verifyNonce || !pass.approvedVersion) return null;
  const t = passToken(pass._id.toString(), pass.approvedVersion, pass.verifyNonce);
  return `/admin/verify?n=${encodeURIComponent(pass.passNumber)}&v=${pass.approvedVersion}&t=${t}`;
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

export interface CompanyPasses {
  entry: PassDoc | null;
  entries: PassDoc[];
  removals: PassDoc[];
  exit: PassDoc | null;
  exits: PassDoc[];
  clearance: ClearanceDoc | null;
  exitUnlocked: boolean;
}

export async function getCompanyPasses(actor: Actor, companyIdInput?: string | null): Promise<CompanyPasses> {
  const companyId = resolveCompanyId(actor, companyIdInput);
  const eventId = oid(actor.eventId);
  const [passes, clearance] = await Promise.all([
    Pass.find({ eventId, companyId }).sort({ createdAt: 1 }).lean<PassDoc[]>(),
    Clearance.findOne({ eventId, companyId }).lean<ClearanceDoc>(),
  ]);
  return {
    entries: passes.filter(p => p.type === "material_entry"),
    exits: passes.filter(p => p.type === "exit"),
    entry: passes.find((p) => p.type === "material_entry") ?? null,
    removals: passes.filter((p) => p.type === "temporary_removal"),
    exit: passes.find((p) => p.type === "exit") ?? null,
    clearance,
    exitUnlocked: exitIsReleased(clearance),
  };
}

export async function getPass(actor: Actor, passId: string): Promise<PassDoc> {
  const pass = await Pass.findOne({ _id: oid(passId), eventId: oid(actor.eventId) }).lean<PassDoc>();
  if (!pass) throw notFound();
  if (!isAdmin(actor) && pass.companyId.toString() !== actor.companyId) throw notFound();
  return pass;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

async function assertCompanyActive(eventId: Types.ObjectId, companyId: Types.ObjectId) {
  const c = await Company.findOne({ _id: companyId, eventId }, { status: 1 }).lean();
  if (!c) throw notFound();
  if (c.status === "cancelled") throw forbidden("This participation has been cancelled.");
}

async function createPass(actor: Actor, type: PassType, draft: PassDraft, slot = 1): Promise<PassDoc> {
  if (actor.role !== "exhibitor") throw forbidden();
  const companyId = resolveCompanyId(actor);
  const eventId = oid(actor.eventId);
  await assertCompanyActive(eventId, companyId);
  const singletonKey = type === "temporary_removal" ? null : vehiclePassKey(companyId.toString(), type, slot);
  if (singletonKey) {
    const existing = await Pass.findOne({ eventId, singletonKey }).lean<PassDoc>();
    if (existing) return existing;
  }
  const event = await Event.findById(eventId).lean<EventDoc>();
  if (!event) throw notFound();
  const { passNumber, seq } = await nextPassNumber(event, type);
  try {
    const doc = await Pass.create({ eventId, companyId, type, singletonKey, passNumber, seq, status: "draft", version: 0, draft, docVersion: 1 });
    await audit(actor, "pass.created", { type: "pass", id: doc._id, companyId }, { passNumber, type });
    return doc.toObject() as PassDoc;
  } catch (e) {
    if (singletonKey && e && typeof e === "object" && "code" in e && (e as { code: number }).code === 11000) {
      // Lost a race with a concurrent request: the other pass wins (a sequence number is skipped, never duplicated).
      const existing = await Pass.findOne({ eventId, singletonKey }).lean<PassDoc>();
      if (existing) return existing;
    }
    throw e;
  }
}

const emptyDraft = (): PassDraft => passDraftSchema.parse({});

export async function ensureEntryPass(actor: Actor) {
  return createPass(actor, "material_entry", emptyDraft());
}

export async function createRemovalPass(actor: Actor) {
  return createPass(actor, "temporary_removal", emptyDraft());
}

function toDraftItems(items: PassItem[] | undefined): PassDraft["items"] {
  return (items ?? []).map((i) => ({ description: i.description, qty: String(i.qty), unit: i.unit, serial: i.serial ?? "", remarks: i.remarks ?? "" }));
}

function toItems(d: PassDraft | null | undefined): PassItem[] {
  return (d?.items ?? [])
    .filter((i) => i.description.trim())
    .map((i) => ({ description: i.description.trim(), qty: Number(i.qty) || 0, unit: i.unit.trim(), serial: i.serial.trim() || null, remarks: i.remarks.trim() || null }));
}

export async function ensureExitPass(actor: Actor) {
  if (actor.role !== "exhibitor") throw forbidden();
  const companyId = resolveCompanyId(actor);
  const eventId = oid(actor.eventId);
  // Preparation is independent of clearance; only approval releases a valid pass.
  const entries = await Pass.find({ eventId, companyId, type: "material_entry" }).lean<PassDoc[]>();
  // Preserve the original convenience for a single entry; multiple trucks are allocated manually.
  const prefill: PassDraft = { ...emptyDraft(), items: entries.length === 1 ? toDraftItems(toItems(entries[0].submitted)) : [] };
  return createPass(actor, "exit", prefill);
}

/** Ensure a total number of distinct vehicle passes; retrying or double-clicking never duplicates slots. */
export async function ensureVehiclePasses(actor: Actor, type: VehiclePassType, total: number) {
  if (actor.role !== "exhibitor") throw forbidden();
  if (type !== "material_entry" && type !== "exit") throw badRequest("Select entry or exit passes.");
  if (!validVehiclePassQuantity(total)) throw badRequest(`Choose 1 to ${MAX_VEHICLE_PASSES} vehicle passes.`);
  const companyId = resolveCompanyId(actor);
  const eventId = oid(actor.eventId);
  await assertCompanyActive(eventId, companyId);
  const existing = await Pass.find({ eventId, companyId, type }).sort({ seq: 1 }).lean<PassDoc[]>();
  // Quantity is a total, never a deletion or an increment. Each slot has an existing unique index.
  if (existing.length < total) {
    if (total === 1 && type === "exit") await ensureExitPass(actor);
    else {
      const occupied = new Set(existing.map(p => p.singletonKey));
      for (let slot = 1, needed = total - existing.length; needed > 0 && slot <= MAX_VEHICLE_PASSES; slot++) {
        if (occupied.has(vehiclePassKey(companyId.toString(), type, slot))) continue;
        await createPass(actor, type, emptyDraft(), slot);
        needed--;
      }
    }
  }
  return Pass.find({ eventId, companyId, type }).sort({ seq: 1 }).lean<PassDoc[]>();
}

// ---------------------------------------------------------------------------
// Draft / submit
// ---------------------------------------------------------------------------

async function loadOwnPass(actor: Actor, passId: string): Promise<PassDoc> {
  if (actor.role !== "exhibitor") throw forbidden();
  const pass = await Pass.findOne({ _id: oid(passId), eventId: oid(actor.eventId), companyId: resolveCompanyId(actor) }).lean<PassDoc>();
  if (!pass) throw notFound();
  await assertCompanyActive(pass.eventId, pass.companyId);
  return pass;
}

async function assertExitStillReleased(pass: PassDoc) {
  if (pass.type !== "exit") return;
  const c = await Clearance.findOne({ eventId: pass.eventId, companyId: pass.companyId }).lean<ClearanceDoc>();
  if (!exitIsReleased(c)) throw forbidden("Confirm dues clearance and release the exit pass before approving it.");
}

export async function savePassDraft(actor: Actor, passId: string, raw: unknown, expectedDocVersion: number) {
  const pass = await loadOwnPass(actor, passId);
  const parsed = passDraftSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const res = await Pass.updateOne({ _id: pass._id, docVersion: expectedDocVersion }, { $set: { draft: parsed.data, draftSavedAt: new Date() }, $inc: { docVersion: 1 } });
  if (res.matchedCount !== 1) throw conflict();
  return { docVersion: expectedDocVersion + 1 };
}

async function computeWarnings(pass: PassDoc, draft: PassDraft) {
  if (pass.type !== "exit") return [];
  const passes = await Pass.find({ eventId: pass.eventId, companyId: pass.companyId, type: { $in: ["material_entry", "exit"] } }).lean<PassDoc[]>();
  const inventory = vehicleInventory(passes.filter(p => p.type === "material_entry"), passes.filter(p => p.type === "exit"), pass._id.toString());
  return reconcilePassItems(toItems({ ...emptyDraft(), items: inventory.entryItems }), toItems({ ...draft, items: [...inventory.otherExitItems, ...draft.items] }));
}

/** Reconcile the submitted exit revision against the latest submitted entry list. */
export async function submittedExitWarnings(pass: PassDoc) {
  if (pass.type !== "exit" || !pass.submitted) return [];
  return computeWarnings(pass, pass.submitted as PassDraft);
}

export async function previewExitWarnings(actor: Actor, passId: string) {
  const pass = await getPass(actor, passId);
  return computeWarnings(pass, (pass.draft ?? pass.submitted) as PassDraft);
}

export async function submitPass(actor: Actor, passId: string, expectedDocVersion: number) {
  const pass = await loadOwnPass(actor, passId);
  if (pass.docVersion !== expectedDocVersion) throw conflict();
  const parsed = passDraftSchema.safeParse(pass.draft ?? {});
  if (!parsed.success) throw invalid(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const draft = { ...parsed.data, items: parsed.data.items.filter((i) => i.description.trim() || i.qty.trim()) };
  const errors = validatePassSubmit(pass.type, draft);
  if (errors.length) throw invalid(errors);
  const version = pass.version + 1;
  const warnings = await computeWarnings(pass, draft);
  const res = await Pass.updateOne(
    { _id: pass._id, docVersion: expectedDocVersion },
    {
      $set: {
        submitted: draft,
        draft,
        submittedAt: new Date(),
        version,
        status: "submitted",
        // a new version immediately invalidates any previous approval and QR
        approvedVersion: null,
        approvedAt: null,
        approvedBy: null,
        approvedByName: "",
        verifyNonce: null,
        reviewReason: "",
        revokedAt: null,
        revokedReason: "",
        warnings,
      },
      $inc: { docVersion: 1 },
    },
  );
  if (res.matchedCount !== 1) throw conflict();
  await Revision.create({
    eventId: pass.eventId,
    companyId: pass.companyId,
    subjectType: "pass",
    subjectId: pass._id,
    passType: pass.type,
    revision: version,
    action: "submitted",
    data: draft,
    actorId: oid(actor.userId),
    actorRole: actor.role,
    actorName: actor.name,
  });
  await audit(actor, "pass.submitted", { type: "pass", id: pass._id, companyId: pass.companyId }, { passNumber: pass.passNumber, version, warnings: warnings.length });
  const company = await Company.findById(pass.companyId, { legalName: 1, displayName: 1 }).lean<CompanyDoc>();
  await notifyAdmins(pass.eventId, {
    title: `${version > 1 ? "Revised" : "New"} ${PASS_TYPE_LABELS[pass.type]} ${pass.passNumber} – ${company?.displayName || company?.legalName}`,
    body: `Version ${version} awaits approval${warnings.length ? ` (${warnings.length} reconciliation warning(s))` : ""}.`,
    link: `/admin/passes/${pass._id}`,
    key: `pass-submitted:${pass._id}:${version}`,
    email: version > 1,
  });
  return { version, docVersion: expectedDocVersion + 1, warnings };
}

// ---------------------------------------------------------------------------
// Admin review / revoke
// ---------------------------------------------------------------------------

export async function reviewPass(actor: Actor, passId: string, decision: "approved" | "changes_requested" | "rejected", version: number, reason: string) {
  assertAdmin(actor);
  const pass = await Pass.findOne({ _id: oid(passId), eventId: oid(actor.eventId) }).lean<PassDoc>();
  if (!pass) throw notFound();
  if (pass.status !== "submitted") throw badRequest("Only submitted passes can be reviewed.");
  if (pass.version !== version) throw conflict("A newer version was submitted. Review the latest version.");
  if (decision !== "approved" && !reason.trim()) throw invalid([{ path: "reason", message: "Reason is required." }]);
  if (decision === "approved" && pass.type === "exit") await assertExitStillReleased(pass);
  // Entry details may have been submitted or revised after the exit submission.
  const warnings = decision === "approved" && pass.type === "exit" ? await submittedExitWarnings(pass) : null;
  const nonce = decision === "approved" ? randomToken(16) : null;
  const res = await Pass.updateOne(
    { _id: pass._id, docVersion: pass.docVersion, version },
    {
      $set:
        decision === "approved"
          ? { status: "approved", approvedVersion: version, approvedAt: new Date(), approvedBy: oid(actor.userId), approvedByName: actor.name, verifyNonce: nonce, reviewReason: reason.trim(), ...(warnings !== null ? { warnings } : {}) }
          : { status: decision, reviewReason: reason.trim(), verifyNonce: null, approvedVersion: null },
      $inc: { docVersion: 1 },
    },
  );
  if (res.matchedCount !== 1) throw conflict();
  await Approval.create({
    eventId: pass.eventId,
    companyId: pass.companyId,
    subjectType: "pass",
    subjectId: pass._id,
    passType: pass.type,
    revision: version,
    decision,
    reason: reason.trim(),
    actorId: oid(actor.userId),
    actorName: actor.name,
  });
  await audit(actor, `pass.${decision}`, { type: "pass", id: pass._id, companyId: pass.companyId }, { passNumber: pass.passNumber, version, reason });
  await notifyCompany(pass.eventId, pass.companyId, {
    title: `${PASS_TYPE_LABELS[pass.type]} ${pass.passNumber} ${decision === "approved" ? "approved" : decision === "rejected" ? "rejected" : "needs changes"}`,
    body: decision === "approved" ? `Version ${version} is approved. Download the printable pass from the portal.` : `Reason: ${reason.trim()}`,
    link: "/portal/passes",
    key: `pass-review:${pass._id}:${version}:${decision}`,
  });
}

export async function revokePass(actor: Actor, passId: string, reason: string) {
  assertAdmin(actor);
  if (!reason.trim()) throw invalid([{ path: "reason", message: "Reason is required." }]);
  const pass = await Pass.findOne({ _id: oid(passId), eventId: oid(actor.eventId) }).lean<PassDoc>();
  if (!pass) throw notFound();
  if (pass.status !== "approved") throw badRequest("Only approved passes can be revoked.");
  const res = await Pass.updateOne(
    { _id: pass._id, docVersion: pass.docVersion },
    { $set: { status: "revoked", verifyNonce: null, revokedAt: new Date(), revokedReason: reason.trim() }, $inc: { docVersion: 1 } },
  );
  if (res.matchedCount !== 1) throw conflict();
  await Approval.create({
    eventId: pass.eventId,
    companyId: pass.companyId,
    subjectType: "pass",
    subjectId: pass._id,
    passType: pass.type,
    revision: pass.version,
    decision: "revoked",
    reason: reason.trim(),
    actorId: oid(actor.userId),
    actorName: actor.name,
  });
  await audit(actor, "pass.revoked", { type: "pass", id: pass._id, companyId: pass.companyId }, { passNumber: pass.passNumber, reason });
  await notifyCompany(pass.eventId, pass.companyId, {
    title: `${PASS_TYPE_LABELS[pass.type]} ${pass.passNumber} revoked`,
    body: `The pass is no longer valid. Reason: ${reason.trim()}`,
    link: "/portal/passes",
    key: `pass-revoked:${pass._id}:${pass.version}`,
  });
}

// ---------------------------------------------------------------------------
// QR verification (admins only)
// ---------------------------------------------------------------------------

export type VerifyResult =
  | { valid: true; pass: PassDoc; company: CompanyDoc | null; stall: StallDoc | null }
  | { valid: false; reason: string; pass?: PassDoc; company?: CompanyDoc | null };

export async function verifyPass(actor: Actor, passNumber: string, version: number, token: string): Promise<VerifyResult> {
  assertAdmin(actor);
  if (!passNumber || !/^[A-Z0-9-]{3,40}$/i.test(passNumber) || !Number.isInteger(version) || !/^[a-f0-9]{40}$/.test(token ?? "")) {
    return { valid: false, reason: "Malformed QR code." };
  }
  const pass = await Pass.findOne({ eventId: oid(actor.eventId), passNumber: passNumber.toUpperCase() }).lean<PassDoc>();
  if (!pass) return { valid: false, reason: "No pass with this number exists for the current event." };
  const company = await Company.findById(pass.companyId).lean<CompanyDoc>();
  await audit(actor, "pass.verified", { type: "pass", id: pass._id, companyId: pass.companyId }, { passNumber, version });
  if (pass.status === "revoked") return { valid: false, reason: `Pass revoked: ${pass.revokedReason || "no reason given"}.`, pass, company };
  if (pass.status !== "approved" || !pass.verifyNonce || !pass.approvedVersion) return { valid: false, reason: "Pass is not currently approved (a newer version may be awaiting approval).", pass, company };
  if (pass.approvedVersion !== version) return { valid: false, reason: `Stale pass: this is version ${version}; the valid version is ${pass.approvedVersion}.`, pass, company };
  const expected = passToken(pass._id.toString(), pass.approvedVersion, pass.verifyNonce);
  if (!safeEqualHex(expected, token)) return { valid: false, reason: "QR signature does not match – the printout is outdated or forged.", pass, company };
  if (company?.status === "cancelled") return { valid: false, reason: "Exhibitor participation is cancelled.", pass, company };
  if (pass.type === "exit") {
    const clearance = await Clearance.findOne({ eventId: pass.eventId, companyId: pass.companyId }).lean<ClearanceDoc>();
    if (!exitIsReleased(clearance)) return { valid: false, reason: "Exit clearance withdrawn or pending.", pass, company };
  }
  const stall = await Stall.findOne({ eventId: pass.eventId, companyId: pass.companyId }).lean<StallDoc>();
  return { valid: true, pass, company, stall };
}

export async function listPassesAdmin(actor: Actor, filter: { status?: string; type?: string; page?: number; pageSize?: number }) {
  assertAdmin(actor);
  const q: Record<string, unknown> = { eventId: oid(actor.eventId) };
  if (filter.status && ["draft", "submitted", "approved", "changes_requested", "rejected", "revoked"].includes(filter.status)) q.status = filter.status;
  if (filter.type && ["material_entry", "temporary_removal", "exit"].includes(filter.type)) q.type = filter.type;
  const pageSize = Math.min(100, Math.max(10, filter.pageSize ?? 25));
  const page = Math.max(1, filter.page ?? 1);
  const [items, total] = await Promise.all([
    Pass.find(q).sort({ updatedAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean<PassDoc[]>(),
    Pass.countDocuments(q),
  ]);
  const companies = await Company.find({ _id: { $in: items.map((p) => p.companyId) } }, { legalName: 1, displayName: 1 }).lean();
  const names = new Map(companies.map((c) => [c._id.toString(), c.displayName || c.legalName]));
  return { items: items.map((p) => ({ ...p, companyName: names.get(p.companyId.toString()) ?? "—" })), total, page, pageSize };
}
