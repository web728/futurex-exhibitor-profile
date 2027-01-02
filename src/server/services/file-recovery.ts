import { createHash, randomUUID } from "node:crypto";
import { Asset, Company, ModuleSubmission, Revision, Notification, Outbox, Membership, Stall, User, type AssetDoc, type CompanyDoc, type ModuleSubmissionDoc, type StallDoc } from "@/server/models";
import { assertAdmin, isAdmin, oid, resolveCompanyId, type Actor } from "@/server/actor";
import { AppError, badRequest, conflict, forbidden, notFound } from "@/server/errors";
import { getStorage, isMissingStorageObject } from "@/server/storage";
import { uploadAsset, validateUpload } from "./assets";
import { applicability, grantUnlock, lockState } from "./modules";
import { getConfig } from "./event";
import { audit } from "@/server/audit";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { enqueue, kickOutbox } from "@/server/messaging/outbox";
import { renderEmail } from "@/server/messaging/templates";
import { MODULE_LABELS, MODULE_PATHS } from "@/lib/constants";
import { notifyAdmins, notifyDepartment } from "./notify";
import { matchesRecoveryFilter, recoveryCandidates, type RecoveryCandidate, type RecoveryFilter, type RecoveryIssue, type RecoveryModule, type RecoveryRow } from "@/lib/file-recovery";

const MAX_COMPANIES = 500;
const VALID_ID = /^[a-f0-9]{24}$/i;
const unavailable = () => new AppError("Storage is temporarily unavailable. Please try again later.", "unavailable", 503);
const recoverableKinds = new Set(["logo", "brochure", "video", "product_photo", "design_pdf"]);

type Candidate = RecoveryCandidate & { companyId: string };
async function inspectCandidate(candidate: Candidate, assetMap: Map<string, AssetDoc>): Promise<RecoveryIssue | null> {
  const base = { module: candidate.module, kind: candidate.kind, label: candidate.label, assetId: candidate.assetId, pending: candidate.pending, filename: "", canRestore: false, mime: "" };
  if (candidate.pending) return { ...base, state: "not_submitted" };
  const asset = assetMap.get(candidate.assetId?.toLowerCase() ?? "");
  if (!asset || String(asset.companyId) !== candidate.companyId || asset.kind !== candidate.kind) return { ...base, state: "invalid_reference" };
  const details = { ...base, filename: asset.originalName, mime: asset.mime };
  try {
    const size = await getStorage().size(asset.storageKey);
    return size > 0 && size === asset.size ? null : { ...details, state: "incomplete", canRestore: true };
  } catch (error) {
    if ((error as { name?: string })?.name === "NoSuchBucket" || !isMissingStorageObject(error)) return { ...details, state: "storage_error" };
    return { ...details, state: "missing", canRestore: true };
  }
}

async function scan(actor: Actor, companyIds?: string[]): Promise<{ rows: RecoveryRow[]; checked: number; storageErrors: number }> {
  const eventId = oid(actor.eventId);
  if (isAdmin(actor)) {
    if (companyIds && (!companyIds.length || companyIds.length > MAX_COMPANIES)) throw badRequest("Select between 1 and 500 exhibitors.");
  } else {
    const own = resolveCompanyId(actor);
    if (companyIds && (companyIds.length !== 1 || companyIds[0] !== String(own))) throw forbidden();
    companyIds = [String(own)];
  }
  const companies = await Company.find({ eventId, status: "active", ...(companyIds ? { _id: { $in: companyIds.map(oid) } } : {}) })
    .sort({ legalName: 1 }).limit(MAX_COMPANIES + 1).lean<CompanyDoc[]>();
  if (companies.length > MAX_COMPANIES) throw badRequest("More than 500 active exhibitors. Select a smaller set before scanning.");
  const ids = companies.map(c => c._id);
  const [stalls, submissions] = await Promise.all([
    Stall.find({ eventId, companyId: { $in: ids } }).lean<StallDoc[]>(),
    ModuleSubmission.find({ eventId, companyId: { $in: ids }, module: { $in: ["catalogue", "design"] } }).lean<ModuleSubmissionDoc[]>(),
  ]);
  const byStall = new Map(stalls.map(s => [String(s.companyId), s]));
  const bySubmission = new Map(submissions.map(s => [`${s.companyId}:${s.module}`, s]));
  const candidates: Candidate[] = [];
  for (const c of companies) {
    const companyId = String(c._id);
    for (const moduleKey of ["catalogue", "design"] as const) {
      const sub = bySubmission.get(`${companyId}:${moduleKey}`);
      const applicable = applicability(moduleKey, byStall.get(companyId) ?? null) === "applicable";
      candidates.push(...recoveryCandidates(moduleKey, sub?.submitted ?? null, applicable).map(r => ({ ...r, companyId })));
    }
  }
  const assetIds = [...new Set(candidates.flatMap(c => c.assetId && VALID_ID.test(c.assetId) ? [c.assetId] : []))];
  const assets = assetIds.length ? await Asset.find({ eventId, companyId: { $in: ids }, _id: { $in: assetIds.map(oid) }, deletedAt: null, scanStatus: { $ne: "infected" } }).lean<AssetDoc[]>() : [];
  const assetMap = new Map(assets.map(a => [String(a._id), a]));
  const issues = new Map<string, RecoveryIssue[]>();
  let storageErrors = 0;
  // Bound parallel HEAD queries; no file bodies are transferred.
  for (let i = 0; i < candidates.length; i += 12) {
    const batch = candidates.slice(i, i + 12);
    const results = await Promise.all(batch.map(c => inspectCandidate(c, assetMap)));
    for (const [index, issue] of results.entries()) {
      if (!issue) continue;
      if (issue.state === "storage_error") storageErrors++;
      const key = batch[index].companyId;
      const row = issues.get(key) ?? [];
      row.push(issue);
      issues.set(key, row);
    }
  }
  const rows = companies.filter(c => issues.has(String(c._id))).map(c => {
    const companyId = String(c._id), stall = byStall.get(companyId);
    return { companyId, companyName: c.displayName || c.legalName, accountEmail: c.accountEmail, stall: stall ? `${stall.hall}/${stall.stallNumber}` : "", issues: issues.get(companyId)! };
  });
  return { rows, checked: companies.length, storageErrors };
}

export async function listRecoveryCompanies(actor: Actor) {
  assertAdmin(actor);
  return scan(actor);
}
export async function listMyRecovery(actor: Actor) {
  if (actor.role !== "exhibitor") throw forbidden();
  return scan(actor);
}

const title = "Action required: Upload missing exhibition files";
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fingerprintFor = (issues: RecoveryIssue[]) => createHash("sha256").update(JSON.stringify(issues.map(i => [i.module, i.kind, i.assetId, i.state]).sort())).digest("hex").slice(0, 24);

/** A request can sit in the outbox. Recheck its recipient and exact issue set before sending. */
export async function recoveryRequestStillNeeded(message: { eventId: unknown; companyId: unknown; userId: unknown; to: string; idempotencyKey: string }): Promise<boolean> {
  const eventId = String(message.eventId), companyId = String(message.companyId), userId = String(message.userId);
  const match = /^file-recovery:([a-f0-9]{24}):([a-f0-9]{24}):([a-f0-9]{24}):(?:\d{4}-\d{2}-\d{2}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}):([a-f0-9]{24})$/i.exec(message.idempotencyKey);
  if (!match || match[1] !== eventId || match[2] !== companyId || match[3] !== userId) return false;
  const [membership, user] = await Promise.all([
    Membership.exists({ eventId: oid(eventId), companyId: oid(companyId), userId: oid(userId) }),
    User.exists({ _id: oid(userId), email: message.to, role: "exhibitor", status: { $ne: "deactivated" } }),
  ]);
  if (!membership || !user) return false;
  const actor: Actor = { eventId, companyId, userId, role: "exhibitor", email: message.to, name: "" };
  const result = await scan(actor);
  const issues = result.rows[0]?.issues ?? [];
  if ((["missing", "pending", "all"] as const).some(filter => {
    const matching = issues.filter(i => matchesRecoveryFilter(i, filter));
    return matching.length > 0 && fingerprintFor(matching) === match[4];
  })) return true;
  if (result.storageErrors > 0) throw unavailable();
  return false;
}

/** Explicit admin send only. Re-check the selected companies at send time, not the stale rendered table. */
export async function sendRecoveryRequests(actor: Actor, companyIds: string[], filter: RecoveryFilter, requestId: string = randomUUID()) {
  assertAdmin(actor);
  if (!REQUEST_ID.test(requestId)) throw badRequest("Reload Missing Files Recovery and try again.");
  if (!["missing", "pending", "all"].includes(filter)) throw badRequest("Unknown recovery filter.");
  const unique = [...new Set(companyIds)];
  if (!unique.length || unique.length > MAX_COMPANIES) throw badRequest("Select between 1 and 500 exhibitors.");
  unique.forEach(oid);
  const { rows, storageErrors } = await scan(actor, unique);
  const eventId = oid(actor.eventId);
  const targets = rows.map(r => ({ ...r, issues: r.issues.filter(i => matchesRecoveryFilter(i, filter)) })).filter(r => r.issues.length);
  const memberships = await Membership.find({ eventId, companyId: { $in: targets.map(r => oid(r.companyId)) } }).lean();
  const users = await User.find({ _id: { $in: memberships.map(m => m.userId) }, role: "exhibitor", status: { $ne: "deactivated" } }).lean();
  const userMap = new Map(users.map(u => [String(u._id), u]));
  const config = targets.length ? await getConfig(actor.eventId) : null;
  let queued = 0, companiesQueued = 0, duplicates = 0, pending = 0, noAccount = 0, failed = 0;
  for (const row of targets) {
    const usersForCompany = [...new Set(memberships.filter(m => String(m.companyId) === row.companyId).map(m => String(m.userId)))].map(id => userMap.get(id)).filter(u => !!u);
    if (!usersForCompany.length) { noAccount++; continue; }
    const fingerprint = fingerprintFor(row.issues);
    const body = [
      "Dear Exhibitor,",
      "Our portal has identified the following missing or unsubmitted files. Please open Missing Files Recovery and follow the instructions. Your existing information remains saved.",
      ...Array.from(new Set(row.issues.map(i => i.module)), module => `• ${MODULE_LABELS[module]}`),
      "Open Missing Files Recovery and select Re-upload File. You can upload a new file. For any form not yet submitted, open the relevant section and complete it.",
    ].join("\n\n");
    const { text, html } = renderEmail({ heading: title, paragraphs: body.split(/\n\n/), cta: { label: "Upload missing files", path: "/portal/file-recovery" } });
    let newlyQueued = 0;
    try {
      // Only reopen affected forms, and only when locked, for the normal revised-file path.
      for (const moduleKey of new Set(row.issues.map(i => i.module))) {
        if (config && (await lockState(config, eventId, oid(row.companyId), moduleKey)).locked) {
          await grantUnlock(actor, row.companyId, moduleKey, "Missing files recovery request", new Date(Date.now() + 48 * 3600_000), { notify: false });
        }
      }
      for (const user of usersForCompany) {
        const prefix = `file-recovery:${eventId}:${row.companyId}:${user._id}:`;
        // A new explicit send can resend a previously delivered or failed reminder.
        // An identical pending/processing email should finish rather than be duplicated.
        const existing = await Outbox.exists({ eventId, companyId: oid(row.companyId), userId: user._id,
          template: "file-recovery", channel: "email", to: user.email, status: { $in: ["pending", "processing"] },
          idempotencyKey: { $regex: `^${prefix}[^:]+:${fingerprint}$` } });
        if (existing) { pending++; continue; }
        const key = `${prefix}${requestId.toLowerCase()}:${fingerprint}`;
        const added = await enqueue({ channel: "email", to: user.email, subject: title, text, html, category: "transactional", template: "file-recovery", idempotencyKey: key, eventId, companyId: row.companyId, userId: user._id });
        if (added) { queued++; newlyQueued++; } else duplicates++;
        await Notification.updateOne({ idempotencyKey: key }, { $setOnInsert: { eventId, userId: user._id, companyId: oid(row.companyId), title, body, link: "/portal/file-recovery", readAt: null, idempotencyKey: key } }, { upsert: true });
      }
      if (newlyQueued) await audit(actor, "file_recovery.requested", { type: "company", id: row.companyId, companyId: row.companyId }, { files: row.issues.length, emails: newlyQueued });
    } catch (error) {
      failed++;
      console.error("[file-recovery] request failed", { companyId: row.companyId, type: (error as { name?: string })?.name });
    }
    if (newlyQueued) companiesQueued++;
  }
  if (queued || pending) await kickOutbox();
  return { queued, companiesQueued, duplicates, pending, noAccount, failed, skipped: unique.length - targets.length, storageErrors };
}

/** Recover a missing submitted attachment. A new file gets its own asset ID and revision. */
export async function reuploadMissingAsset(actor: Actor, assetId: string, data: Buffer, filename: string, companyIdInput?: string) {
  const companyId = resolveCompanyId(actor, companyIdInput);
  const eventId = oid(actor.eventId);
  await consumeRateLimit("file-recovery", actor.userId, 120, 3600);
  const asset = await Asset.findOne({ _id: oid(assetId), eventId, companyId, deletedAt: null, scanStatus: { $ne: "infected" } }).lean<AssetDoc>();
  if (!asset || !recoverableKinds.has(asset.kind)) throw notFound();
  const moduleKey: RecoveryModule = asset.kind === "design_pdf" ? "design" : "catalogue";
  const [company, stall, sub] = await Promise.all([
    Company.exists({ _id: companyId, eventId, status: "active" }),
    Stall.findOne({ eventId, companyId }).lean<StallDoc>(),
    ModuleSubmission.findOne({ eventId, companyId, module: moduleKey }).lean<ModuleSubmissionDoc>(),
  ]);
  if (!company || !sub?.submitted || !recoveryCandidates(moduleKey, sub?.submitted ?? null, applicability(moduleKey, stall) === "applicable").some(r => r.kind === asset.kind && r.assetId?.toLowerCase() === String(asset._id))) throw notFound();
  const { mime } = validateUpload(asset.kind, data);
  const exact = mime === asset.mime && data.length === asset.size && createHash("sha256").update(data).digest("hex") === asset.sha256?.toLowerCase();
  const storage = getStorage();
  let missing = false;
  try {
    const size = await storage.size(asset.storageKey);
    if (size === asset.size && size > 0) return { alreadyAvailable: true, reviewRequired: false };
  } catch (error) {
    if ((error as { name?: string })?.name === "NoSuchBucket" || !isMissingStorageObject(error)) throw unavailable();
    missing = true;
  }
  if (exact && missing) {
    try {
      await storage.put(asset.storageKey, data, mime);
      if (await storage.size(asset.storageKey) !== data.length) throw unavailable();
    } catch {
      throw unavailable();
    }
    await audit(actor, "asset.original_restored", { type: "asset", id: asset._id, companyId }, { kind: asset.kind, size: asset.size });
    return { alreadyAvailable: false, reviewRequired: false };
  }

  // Store new bytes under a fresh private key, then atomically replace only this
  // reference. Old asset metadata and historical revisions remain unchanged.
  const replacement = await uploadAsset(actor, { kind: asset.kind, filename, data, companyId: String(companyId) });
  const oldId = String(asset._id), newId = String(replacement._id);
  const matches = (value: unknown) => typeof value === "string" && value.toLowerCase() === oldId;
  const replace = (record: Record<string, unknown> | null) => {
    if (!record) return null;
    const updated = { ...record };
    if (asset.kind === "product_photo") {
      if (Array.isArray(updated.productPhotoAssetIds)) updated.productPhotoAssetIds = updated.productPhotoAssetIds.map(id => matches(id) ? newId : id);
    } else {
      const field = asset.kind === "design_pdf" ? "designPdfAssetId" : `${asset.kind}AssetId`;
      if (matches(updated[field])) updated[field] = newId;
    }
    return updated;
  };
  const submitted = replace(sub.submitted), draft = replace(sub.draft);
  const revision = sub.revision + 1, now = new Date();
  const reviewRequired = moduleKey === "design";
  const result = await ModuleSubmission.updateOne(
    { _id: sub._id, version: sub.version, revision: sub.revision },
    { $set: { submitted, draft, revision, submittedAt: now, lastActorRole: actor.role,
      ...(reviewRequired ? { status: "submitted", review: null, technicalReview: null } : {}) },
      $inc: { version: 1 } },
  );
  if (result.matchedCount !== 1) throw conflict();
  await Revision.create({ eventId, companyId, subjectType: "module", subjectId: sub._id, module: moduleKey,
    revision, action: "submitted", data: submitted, totals: sub.totals, reason: "Missing file re-uploaded",
    actorId: oid(actor.userId), actorRole: actor.role, actorName: actor.name });
  await audit(actor, "asset.reuploaded", { type: "asset", id: replacement._id, companyId }, { previousAssetId: oldId, kind: asset.kind, revision });
  if (reviewRequired) {
    await notifyDepartment(eventId, "technical", { title: "Stall design ready for review", body: "An exhibitor re-uploaded a missing stall design.", link: "/department", key: `technical-submitted:${sub._id}:${revision}` });
    await notifyAdmins(eventId, { title: "Revised stall design ready for review", body: "An exhibitor re-uploaded a missing stall design.", link: `/admin/exhibitors/${companyId}/${MODULE_PATHS.design}`, key: `module-submitted:${sub._id}:${revision}`, email: false });
  }
  return { alreadyAvailable: false, reviewRequired };
}
