import { Types } from "mongoose";
import { z } from "zod";
import { Company, Stall, Visitor, Interaction, VisitMeeting, ModuleSubmission, MatchVector, LeadFollowup, EngagementMessage } from "@/server/models";
import { assertAdmin, assertExhibitor, isAdmin, oid, type Actor } from "@/server/actor";
import { badRequest, conflict, forbidden, notFound } from "@/server/errors";
import { randomToken, sha256Hex } from "@/server/security/crypto";
import { BADGE_PATTERN, ACCESS_PATTERN, parseWarpBayBadge, isSupportedVisitorBadge, dayInZone, keywordScore, leadTemperature, cosineSimilarity, scanBucket } from "@/lib/engagement";
import { getCurrentEvent, getConfig } from "./event";
import { audit } from "@/server/audit";
import { notifyCompany } from "./notify";
import { enqueue, kickOutbox } from "@/server/messaging/outbox";
import { renderEmail } from "@/server/messaging/templates";
import QRCode from "qrcode";
import { lookupWebsiteRegistration } from "./registration-source";

const text = (max: number) => z.string().trim().max(max);
const registration = z.object({ name: text(120).min(2), email: z.string().trim().email().max(254).transform((s) => s.toLowerCase()), phone: text(30).refine((s) => !s || /^\+?[0-9 ()-]{7,30}$/.test(s)), company: text(160).min(1), designation: text(100), interests: text(500), consent: z.literal(true), shareContact: z.boolean() });
const scanInput = z.object({ badge: z.string().max(700).refine(isSupportedVisitorBadge), requestId: z.string().uuid(), owner: z.string().max(150), observedAt: z.string().datetime(), offline: z.boolean(), rating: z.number().int().min(0).max(5), notes: text(1000) });
const meetingInput = z.object({ companyId: z.string().regex(/^[a-f0-9]{24}$/), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/), message: text(500).min(1) });
export function duplicate(err: unknown) { return !!err && typeof err === "object" && "code" in err && err.code === 11000; }
export function scannerOwner(actor: Actor) { return `${actor.eventId}:${actor.userId}:${actor.companyId ?? "entrance"}`; }
export async function registerVisitor(input: unknown, source: "web" | "whatsapp" = "web", stableAccess?: string) {
  const parsed = registration.safeParse(input);
  if (!parsed.success) throw badRequest("Enter a valid name, email, company and consent to registration. Check field lengths.");
  const ev = await getCurrentEvent();
  if (Date.now() > ev.endDate.getTime() + 86400000) throw badRequest("Registration for this event has closed.");
  const { consent: _consent, ...fields } = parsed.data;
  const access = stableAccess ?? randomToken();
  let created;
  try {
    created = await Visitor.create({ ...fields, eventId: ev._id, source, consentAt: new Date(), accessHash: sha256Hex(access), badgeCode: `FXV1.${randomToken(24)}`, status: process.env.VISITOR_AUTO_APPROVE === "true" ? "approved" : "pending" });
  } catch (err) {
    if (duplicate(err)) {
      if (source === "whatsapp" && stableAccess && await Visitor.exists({ eventId: ev._id, email: fields.email, source, accessHash: sha256Hex(access) })) return { access };
      throw conflict("Registration could not be created. If already registered, use your private access code or contact the organizer.");
    }
    throw err;
  }
  if (process.env.VISITOR_EMAIL_ACCESS === "true" && created) {
    try {
      const mail = renderEmail({ heading: "Visitor registration received", paragraphs: [`Your private visitor access code: ${access}`, "Keep the code private. Use Visitor Connect to check approval and download your QR badge."], cta: { label: "Open Visitor Connect", path: "/visitor" } });
      await enqueue({ channel: "email", to: fields.email, subject: "Your Futurex visitor registration", ...mail, template: "visitor-registration", category: "transactional", eventId: ev._id, idempotencyKey: `visitor-registration:${created._id}` });
      await kickOutbox();
    } catch { console.warn("[engagement] Registration saved; access email could not be queued."); }
  }
  return { access };
}
async function visitorByAccess(access: unknown) {
  if (typeof access !== "string" || !ACCESS_PATTERN.test(access)) throw forbidden("Enter your private visitor access code.");
  const ev = await getCurrentEvent();
  const visitor = await Visitor.findOne({ eventId: ev._id, accessHash: sha256Hex(access), status: { $ne: "revoked" } }).lean();
  if (!visitor || (visitor.accessExpiresAt && visitor.accessExpiresAt.getTime() <= Date.now())) throw forbidden("Sign-in has expired. Please sign in again.");
  return { ev, visitor };
}
async function directoryEntries(interest = "") {
  const ev = await getCurrentEvent();
  const companies = await Company.find({ eventId: ev._id, status: "active", "marketing.publishConsent": true }, { legalName: 1, displayName: 1 }).limit(2000).lean();
  const ids = companies.map((c) => c._id);
  const [stalls, catalogues] = await Promise.all([
    Stall.find({ eventId: ev._id, companyId: { $in: ids }, confirmed: true }, { companyId: 1, hall: 1, stallNumber: 1 }).lean(),
    ModuleSubmission.find({ eventId: ev._id, companyId: { $in: ids }, module: "catalogue", submitted: { $ne: null } }, { companyId: 1, submitted: 1 }).lean(),
  ]);
  const stallMap = new Map(stalls.map((s) => [String(s.companyId), s]));
  const catMap = new Map(catalogues.map((c) => [String(c.companyId), c.submitted]));
  return companies.map((c) => {
    const id = String(c._id), s = stallMap.get(id), cat = catMap.get(id);
    const name = c.displayName || c.legalName;
    const description = [cat?.productsDescription, cat?.productsDisplayed].filter((v): v is string => typeof v === "string").join(" ").slice(0, 1500);
    const matchText = `${name} ${description} ${typeof cat?.targetBuyers === "string" ? cat.targetBuyers : ""}`;
    return { id, name, hall: s?.hall ?? "", stall: s?.stallNumber ?? "", description, match: keywordScore(interest, matchText) };
  }).sort((a, b) => b.match - a.match || a.name.localeCompare(b.name));
}
export async function publicDirectory(interest = "") { return directoryEntries(interest); }

// Semantic matching is opt-in per request. The default directory never calls an AI provider.
const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIMENSIONS = 256;
function redactContactText(value: string): string {
  return value.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email removed]").replace(/\+?\d[\d ()-]{7,}\d/g, "[phone removed]");
}
async function embed(input: string[]) {
  const key = process.env.ENGAGEMENT_OPENAI_API_KEY;
  if (!key) throw badRequest("AI matching is not configured. Use the standard recommendations.");
  const response = await fetch("https://api.openai.com/v1/embeddings", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: EMBEDDING_MODEL, dimensions: EMBEDDING_DIMENSIONS, encoding_format: "float", input }), signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Embedding provider returned ${response.status}`);
  const result = z.object({ data: z.array(z.object({ index: z.number().int(), embedding: z.array(z.number().finite()).length(EMBEDDING_DIMENSIONS) })) }).parse(await response.json());
  const sorted = result.data.sort((a, b) => a.index - b.index);
  if (sorted.length !== input.length || sorted.some((v, i) => v.index !== i)) throw new Error("Incomplete embedding result");
  return sorted.map((v) => v.embedding);
}
export async function semanticMatches(access: unknown, consent: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  if (visitor.status !== "approved") throw forbidden("Your visitor registration must be approved first.");
  if (consent !== true) throw badRequest("Consent to sending your business-interest text to the AI provider is required.");
  if (!visitor.interests.trim()) throw badRequest("Add business interests during registration to receive recommendations.");
  if (!process.env.ENGAGEMENT_OPENAI_API_KEY) throw badRequest("AI matching is not configured. Standard recommendations are available.");
  const entries = (await directoryEntries(visitor.interests)).slice(0, 100);
  if (!entries.length) return { directory: [], mode: "semantic" };
  const documents = entries.map((e) => { const value = redactContactText(`${e.name} ${e.description}`).slice(0, 1700); return { ...e, value, hash: sha256Hex(`${EMBEDDING_MODEL}:${EMBEDDING_DIMENSIONS}:${value}`) }; });
  const existing = await MatchVector.find({ eventId: ev._id, companyId: { $in: documents.map((e) => oid(e.id)) } }).lean();
  const cached = new Map(existing.map((e) => [String(e.companyId), e]));
  const missing = documents.filter((e) => cached.get(e.id)?.contentHash !== e.hash || cached.get(e.id)?.vector?.length !== EMBEDDING_DIMENSIONS);
  const vectors = await embed([redactContactText(visitor.interests).slice(0, 500), ...missing.map((e) => e.value)]);
  const fresh = new Map(missing.map((e, i) => [e.id, vectors[i + 1]]));
  if (missing.length) {
    try { await MatchVector.bulkWrite(missing.map((e) => ({ updateOne: { filter: { eventId: ev._id, companyId: oid(e.id) }, update: { $set: { contentHash: e.hash, vector: fresh.get(e.id)! } }, upsert: true } }))); }
    catch { console.warn("[engagement] AI result available; cache update failed."); }
  }
  return { mode: "semantic", directory: documents.map(({ value: _value, hash: _hash, ...e }) => ({ ...e, similarity: Math.round(cosineSimilarity(vectors[0], fresh.get(e.id) ?? cached.get(e.id)?.vector ?? []) * 100) / 100 })).sort((a, b) => b.similarity - a.similarity || b.match - a.match) };
}
export async function visitorDashboard(access: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  const [directory, meetings, config] = await Promise.all([
    publicDirectory(visitor.interests), VisitMeeting.find({ eventId: ev._id, visitorId: visitor._id }).sort({ createdAt: -1 }).limit(200).lean(), getConfig(ev._id),
  ]);
  return { name: visitor.name, interests: visitor.interests ?? "", status: visitor.status, aiAvailable: !!process.env.ENGAGEMENT_OPENAI_API_KEY, externalBadge: visitor.source === "warpbay", badge: visitor.status === "approved" && visitor.source !== "warpbay" ? visitor.badgeCode : null,
    qr: visitor.status === "approved" && visitor.source !== "warpbay" ? await QRCode.toDataURL(visitor.badgeCode, { width: 320, margin: 3 }) : null,
    directory, meetings: meetings.map((m) => ({ companyId: String(m.companyId), day: m.day, time: m.time, status: m.status, message: m.message })), eventName: ev.name, venue: ev.venue, open: config.visitorHours.open, close: config.visitorHours.close, start: dayInZone(ev.startDate, ev.timezone), end: dayInZone(ev.endDate, ev.timezone) };
}
export async function saveVisitorInterests(access: unknown, input: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  if (visitor.status !== "approved") throw forbidden("Your visitor identity must be approved first.");
  const parsed = text(500).safeParse(input);
  if (!parsed.success) throw badRequest("Business interests must be under 500 characters.");
  const result = await Visitor.updateOne({ _id: visitor._id, eventId: ev._id, status: "approved", accessHash: visitor.accessHash }, { $set: { interests: parsed.data } });
  if (!result.matchedCount) throw conflict("Visitor access changed. Open the portal again.");
  return { directory: await publicDirectory(parsed.data), interests: parsed.data };
}
export async function visitorStatus(access: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  const meetings = await VisitMeeting.find({ eventId: ev._id, visitorId: visitor._id }).sort({ createdAt: -1 }).limit(200).lean();
  return { status: visitor.status, meetings: meetings.map((m) => ({ companyId: String(m.companyId), day: m.day, time: m.time, status: m.status, message: m.message })) };
}
export async function requestMeeting(access: unknown, input: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  if (visitor.status !== "approved") throw forbidden("Your visitor registration must be approved first.");
  const parsed = meetingInput.safeParse(input);
  if (!parsed.success) throw badRequest("Select a valid company, date, time and meeting message.");
  const data = parsed.data;
  if (data.day < dayInZone(ev.startDate, ev.timezone) || data.day > dayInZone(ev.endDate, ev.timezone) || data.day < dayInZone(new Date(), ev.timezone)) throw badRequest("Choose a date within the exhibition that has not passed.");
  const config = await getConfig(ev._id);
  if (data.time < config.visitorHours.open || data.time >= config.visitorHours.close) throw badRequest("Choose a meeting time within published visitor hours.");
  const companyId = oid(data.companyId);
  if (!(await Company.exists({ _id: companyId, eventId: ev._id, status: "active", "marketing.publishConsent": true }))) throw notFound("This exhibitor is not available for meetings.");
  try {
    const meeting = await VisitMeeting.create({ ...data, companyId, eventId: ev._id, visitorId: visitor._id, status: "requested" });
    // Notification failure must not turn an already saved meeting into a failed request.
    try { await notifyCompany(ev._id, companyId, { title: "New visitor meeting request", body: `A visitor requested a meeting on ${data.day} at ${data.time}. Open Visitor Leads & Meetings to respond.`, key: `visitor-meeting:${meeting._id}`, companyId, link: "/portal/visitor-leads/meetings" }); }
    catch { console.warn("[engagement] Meeting saved; notification could not be queued."); }
  } catch (err) { if (duplicate(err)) throw conflict("You already requested this meeting slot."); throw err; }
}
// Unknown external badges are NOT proof of registration or permission to enter.
// Store a deterministic internal identity, never the raw QR or a fabricated deliverable email.
function externalBadge(raw: unknown) {
  const parsed = parseWarpBayBadge(raw);
  if (!parsed || process.env.WARP_BAY_CAPTURE_ENABLED === "false") return null;
  const key = sha256Hex(`${parsed.code}:${parsed.id}`);
  return { ...parsed, badgeCode: `WB1.${key}`, internalContactKey: `warpbay:${key}` };
}
function displayEmail(email: string | undefined) { return email?.startsWith("warpbay:") ? "" : email ?? ""; }
async function externalVisitor(eventId: Types.ObjectId, badge: NonNullable<ReturnType<typeof externalBadge>>, create: boolean, useWebsite = true) {
  const filter = { eventId, badgeCode: badge.badgeCode };
  const existing = await Visitor.findOne(filter).lean();
  if (existing?.status === "revoked" || existing?.status === "approved" || (useWebsite && (existing?.websiteRegistrationId || existing?.rosterVerifiedAt))) return existing;
  // Only a verified exact provider ID plus matching QR profile may promote an external record.
  // Source failure is retryable; never discard an offline scan or silently authorize entrance.
  const matched = useWebsite ? await lookupWebsiteRegistration(String(eventId), badge) : null;
  if (matched) {
    const collision = await Visitor.exists({ eventId, $or: [{ email: matched.email }, { websiteRegistrationId: matched.registrationId }], ...(existing ? { _id: { $ne: existing._id } } : {}) });
    if (collision) {
      const current = await Visitor.findOne(filter).lean();
      if (current?.websiteRegistrationId === matched.registrationId) return current;
      throw conflict("This website registration is linked to another badge. Ask the organizer to reconcile the identity; no duplicate visitor was created.");
    }
    const fields = { name: matched.name, company: matched.company, designation: matched.designation, email: matched.email, phone: matched.phone, interests: matched.interests, shareContact: matched.shareContact, websiteRegistrationId: matched.registrationId, status: "approved" as const };
    try {
      if (existing) {
        await Visitor.updateOne({ _id: existing._id, eventId, status: "pending" }, { $set: fields });
      } else {
        await Visitor.create({ ...filter, ...fields, accessHash: sha256Hex(randomToken()), source: "warpbay" });
      }
    } catch (err) {
      if (!duplicate(err)) throw err;
      const current = await Visitor.findOne(filter).lean();
      if (!current || current.websiteRegistrationId !== matched.registrationId) throw conflict("This registration is already linked. Ask the organizer to review the badge.");
    }
    return Visitor.findOne(filter).lean();
  }
  if (existing || !create) return existing;
  try {
    await Visitor.create({ ...filter, name: badge.name, company: badge.company, designation: badge.designation, email: badge.internalContactKey, phone: "", interests: "", shareContact: false, accessHash: sha256Hex(randomToken()), source: "warpbay", status: "pending" });
  } catch (err) { if (!duplicate(err)) throw err; }
  return Visitor.findOne(filter).lean();
}
export async function lookupBadge(actor: Actor, badge: unknown) {
  if (!isAdmin(actor)) assertExhibitor(actor);
  if (!isSupportedVisitorBadge(badge)) throw badRequest("Scan a valid exhibition visitor badge.");
  const eventId = oid(actor.eventId), admin = isAdmin(actor);
  const external = externalBadge(badge);
  if (!external && !BADGE_PATTERN.test(badge)) throw badRequest("This badge format is disabled.");
  const visitor = external ? await externalVisitor(eventId, external, false) : await Visitor.findOne({ eventId, badgeCode: badge, status: "approved" }).lean();
  if (external && !visitor && !admin) return { name: external.name, company: external.company, designation: external.designation, visits: 0, verified: false, email: "", phone: "" };
  if (!visitor || visitor.status === "revoked" || (visitor.status !== "approved" && (admin || !external))) throw notFound("Badge not verified. Ask the event help desk.");
  if (admin && external && visitor.websiteRegistrationId && !visitor.rosterVerifiedAt) throw notFound("Website registration matched, but this badge needs organizer roster verification for entrance check-in.");
  const visits = await Interaction.countDocuments({ eventId, visitorId: visitor._id, kind: admin ? "entrance" : "booth", companyId: admin ? null : oid(actor.companyId!) });
  const share = admin || (visitor.status === "approved" && visitor.shareContact);
  return { name: visitor.name, company: visitor.company, designation: visitor.designation, visits, verified: visitor.status === "approved", websiteMatched: !!visitor.websiteRegistrationId, email: share ? displayEmail(visitor.email) : "", phone: share ? visitor.phone ?? "" : "" };
}
const rosterRow = z.object({ badge: z.string().max(700), email: z.union([z.literal(""), z.string().trim().email().max(254)]), phone: text(30).refine((s) => !s || /^\+?[0-9 ()-]{7,30}$/.test(s)), shareContact: z.boolean(), interests: text(500).optional() });
/** Admin confirms authoritative roster provenance; no self-approval or inference from QR text. */
export async function importWarpBayRoster(actor: Actor, input: unknown) {
  assertAdmin(actor);
  const parsed = z.object({ confirmed: z.literal(true), rows: z.array(rosterRow).min(1).max(100) }).safeParse(input);
  if (!parsed.success) throw badRequest("Confirm roster verification and supply 1–100 valid rows with optional email and phone.");
  const eventId = oid(actor.eventId);
  const results: { row: number; ok: boolean; message: string }[] = [];
  for (const [i, row] of parsed.data.rows.entries()) {
    const badge = externalBadge(row.badge);
    if (!badge) { results.push({ row: i + 1, ok: false, message: "Unsupported visitor QR format." }); continue; }
    try {
      const current = await externalVisitor(eventId, badge, true, false);
      if (!current || current.status === "revoked") { results.push({ row: i + 1, ok: false, message: "Revoked badge or identity unavailable; review the registration separately." }); continue; }
      const email = row.email.toLowerCase();
      if (email && await Visitor.exists({ eventId, email, _id: { $ne: current._id } })) { results.push({ row: i + 1, ok: false, message: "Email belongs to another visitor record. Organizer must reconcile the identities." }); continue; }
      const result = await Visitor.updateOne({ _id: current._id, eventId, status: { $ne: "revoked" } }, { $set: { name: badge.name, company: badge.company, designation: badge.designation, ...(email ? { email } : {}), ...(row.phone ? { phone: row.phone } : {}), ...(row.interests ? { interests: row.interests } : {}), shareContact: row.shareContact, status: "approved", rosterVerifiedAt: new Date() } });
      results.push({ row: i + 1, ok: !!result.matchedCount, message: result.matchedCount ? "Verified roster identity saved." : "Badge changed during import; review and retry." });
    } catch (err) {
      if (!duplicate(err)) throw err;
      results.push({ row: i + 1, ok: false, message: "Conflicting visitor identity. Review the roster before retrying." });
    }
  }
  await audit(actor, "visitor.warpbay_roster_imported", { type: "visitor_engagement" }, { rows: results.length, verified: results.filter((r) => r.ok).length });
  return { results };
}
/** Optional private portal access for an already-registered, verified external visitor. */
export async function setWebsiteContactSharing(actor: Actor, id: string, status: unknown) {
  assertAdmin(actor);
  if (status !== "allow" && status !== "deny") throw badRequest("Select a valid contact-sharing decision.");
  const result = await Visitor.updateOne({ _id: oid(id), eventId: oid(actor.eventId), websiteRegistrationId: { $type: "string" }, status: "approved" }, { $set: { shareContact: status === "allow" } });
  if (!result.matchedCount) throw notFound("Linked and approved website visitor not found.");
  await audit(actor, "visitor.contact_sharing_updated", { type: "visitor", id }, { allowed: status === "allow" });
}
export async function sendExternalVisitorAccess(actor: Actor, id: string) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const visitor = await Visitor.findOne({ _id: oid(id), eventId, source: "warpbay", status: "approved" }).lean();
  if (!visitor || !displayEmail(visitor.email)) throw badRequest("Import the verified visitor email before sending portal access.");
  const access = randomToken();
  const changed = await Visitor.updateOne({ _id: visitor._id, eventId, status: "approved", accessHash: visitor.accessHash }, { $set: { accessHash: sha256Hex(access) }, $unset: { accessExpiresAt: "", loginOtpHash: "", loginOtpExpiresAt: "" } });
  if (!changed.matchedCount) throw conflict("Visitor changed. Reload the registration and retry.");
  const mail = renderEmail({ heading: "Your exhibition networking access", paragraphs: [`Private access code: ${access}`, "Keep your existing visitor badge. You do not need to register again. Use this code for your meetings and exhibitor recommendations."], cta: { label: "Open Visitor Connect", path: "/visitor" } });
  try { await enqueue({ channel: "email", to: visitor.email, subject: "Futurex visitor networking access", ...mail, template: "visitor-external-access", category: "transactional", eventId, idempotencyKey: `visitor-external-access:${visitor._id}:${sha256Hex(access)}` }); }
  catch (error) { await Visitor.updateOne({ _id: visitor._id, eventId, accessHash: sha256Hex(access) }, visitor.accessExpiresAt ? { $set: { accessHash: visitor.accessHash, accessExpiresAt: visitor.accessExpiresAt } } : { $set: { accessHash: visitor.accessHash } }); throw error; }
  await audit(actor, "visitor.external_access_queued", { type: "visitor", id }, {});
  try { await kickOutbox(); } catch { console.warn("[engagement] Visitor access email queued; immediate outbox kick unavailable."); }
}
export async function captureScan(actor: Actor, input: unknown) {
  if (!isAdmin(actor)) assertExhibitor(actor);
  const parsed = scanInput.safeParse(input);
  if (!parsed.success) throw badRequest("Invalid scan. Scan a valid exhibition visitor badge.");
  const data = parsed.data;
  if (data.owner !== scannerOwner(actor)) throw forbidden("This pending scan belongs to another account or event. Sign in to the original account.");
  const eventId = oid(actor.eventId), scannerId = oid(actor.userId), companyId = actor.companyId ? oid(actor.companyId) : null;
  const kind = isAdmin(actor) ? "entrance" : "booth";
  const prior = await Interaction.findOne({ eventId, scannerId, requestId: data.requestId }).lean();
  if (prior) return { saved: true, duplicate: true };
  const clientAt = new Date(data.observedAt), now = Date.now();
  if (clientAt.getTime() > now + 300000 || clientAt.getTime() < now - 14 * 86400000) throw badRequest("Scan time is outside the allowed synchronization window. Check device date and time.");
  const ev = await getCurrentEvent();
  if (String(ev._id) !== actor.eventId) throw forbidden("The current event has changed. Sign in again before synchronizing.");
  if (process.env.VISITOR_ALLOW_TEST_SCANS !== "true" && (clientAt < ev.startDate || clientAt > ev.endDate || now < ev.startDate.getTime())) throw badRequest("Scans are only accepted for exhibition dates. Use a separate staging database for testing.");
  const external = externalBadge(data.badge);
  if (!external && !BADGE_PATTERN.test(data.badge)) throw badRequest("This badge format is disabled.");
  const visitor = external ? await externalVisitor(eventId, external, kind === "booth") : await Visitor.findOne({ eventId, badgeCode: data.badge, status: "approved" }).lean();
  if (!visitor || visitor.status === "revoked" || (visitor.status !== "approved" && (kind === "entrance" || !external))) throw notFound("Badge not verified for this operation. Ask the organizer to verify the roster or resolve the badge status.");
  if (kind === "entrance" && external && visitor.websiteRegistrationId && !visitor.rosterVerifiedAt) throw notFound("Website registration matched, but this badge needs organizer roster verification for entrance check-in.");
  const delayed = data.offline || now - clientAt.getTime() > 30000;
  const observedAt = delayed ? clientAt : new Date(now);
  const stall = companyId ? await Stall.findOne({ eventId, companyId }).lean() : null;
  try { await Interaction.create({ eventId, scannerId, companyId, visitorId: visitor._id, requestId: data.requestId, kind, observedAt, dedupeBucket: scanBucket(clientAt), offline: delayed, verifiedAtCapture: visitor.status === "approved", rating: kind === "booth" ? data.rating : 0, notes: kind === "booth" ? data.notes : "", hall: stall?.hall ?? "", stall: stall?.stallNumber ?? "" }); }
  catch (err) { if (duplicate(err)) return { saved: true, duplicate: true }; throw err; }
  return { saved: true, duplicate: false };
}
export async function setVisitorStatus(actor: Actor, id: string, status: unknown) {
  assertAdmin(actor);
  if (status !== "approved" && status !== "revoked" && status !== "pending") throw badRequest("Invalid registration status.");
  const filter = { _id: oid(id), eventId: oid(actor.eventId) };
  if (status === "approved" && await Visitor.exists({ ...filter, source: "warpbay", status: { $ne: "approved" } })) throw badRequest("Verify visitor identities using the authorized registration list. A decoded QR alone is not proof of registration.");
  const result = await Visitor.updateOne(status === "approved" ? { ...filter, $or: [{ source: { $ne: "warpbay" } }, { status: "approved" }] } : filter, { $set: { status } });
  if (!result.matchedCount) throw notFound("Visitor not found.");
  await audit(actor, "visitor.status_updated", { type: "visitor", id }, { status });
}
export async function decideMeeting(actor: Actor, id: string, status: unknown) {
  assertExhibitor(actor);
  if (status !== "accepted" && status !== "declined") throw badRequest("Invalid meeting status.");
  try {
    const eventId = oid(actor.eventId), companyId = oid(actor.companyId!);
    const result = await VisitMeeting.findOneAndUpdate({ _id: oid(id), eventId, companyId, status: "requested" }, { $set: { status } }, { returnDocument: "after" }).lean();
    if (!result) throw conflict("Meeting already updated or no longer available.");
    await audit(actor, "visitor.meeting_updated", { type: "visitor_meeting", id, companyId: actor.companyId }, { status });
    try {
      const visitor = await Visitor.findOne({ eventId, _id: result.visitorId, status: "approved" }).lean();
      if (visitor && displayEmail(visitor.email)) {
        const company = await Company.findOne({ _id: companyId, eventId }, { displayName: 1, legalName: 1 }).lean();
        const mail = renderEmail({ heading: `Your meeting request was ${status}`, paragraphs: [`Exhibitor: ${company?.displayName || company?.legalName || "Exhibitor"}`, `Requested date and time: ${result.day} at ${result.time} IST.`, "Open your visitor account for current meeting details."], cta: { label: "My meetings", path: "/visitor" } });
        await enqueue({ channel: "email", to: visitor.email, subject: `Exhibition meeting ${status}`, ...mail, template: "visitor-meeting-decision", category: "transactional", eventId, companyId, idempotencyKey: `visitor-meeting-decision:${id}:${status}` });
        await kickOutbox();
      }
    } catch { console.warn("[engagement] Meeting decision saved; notification could not be queued."); }
  } catch (err) { if (duplicate(err)) throw conflict("Another meeting is already accepted for this slot."); throw err; }
}
export async function saveLeadFollowup(actor: Actor, input: unknown) {
  assertExhibitor(actor);
  const parsed = z.object({ visitorId: z.string().regex(/^[a-f0-9]{24}$/), version: z.number().int().min(0), stage: z.enum(["new", "contacted", "quotation", "negotiation", "converted", "closed"]), nextAction: text(1000), followUpOn: z.string().refine((s) => !s || /^\d{4}-\d{2}-\d{2}$/.test(s)) }).safeParse(input);
  if (!parsed.success) throw badRequest("Enter a valid follow-up status, date and note.");
  const { visitorId, version, ...fields } = parsed.data;
  const filter = { eventId: oid(actor.eventId), companyId: oid(actor.companyId!), visitorId: oid(visitorId) };
  if (!(await Interaction.exists({ ...filter, kind: "booth" }))) throw forbidden("This visitor is not a lead for your company.");
  if (!(await Visitor.exists({ eventId: filter.eventId, _id: filter.visitorId, status: { $ne: "revoked" } }))) throw forbidden("This visitor is no longer available for follow-up.");
  if (version === 0) {
    try { await LeadFollowup.create({ ...filter, ...fields, version: 1 }); }
    catch (error) { if (duplicate(error)) throw conflict("A newer follow-up already exists. Reopen the lead before retrying."); throw error; }
  } else {
    const updated = await LeadFollowup.updateOne({ ...filter, version }, { $set: fields, $inc: { version: 1 } });
    if (!updated.matchedCount) throw conflict("Another user changed this follow-up. Your unsaved note is still here; reopen the lead before retrying.");
  }
  await audit(actor, "visitor.lead_followup_updated", { type: "visitor_lead", id: visitorId, companyId: actor.companyId }, { stage: fields.stage });
  return { saved: true, version: version + 1 };
}
export async function staffDashboard(actor: Actor, exportMode = false, selectedCompany?: string, view?: "overview" | "registrations" | "attendance" | "leads" | "history" | "meetings") {
  if (!isAdmin(actor)) assertExhibitor(actor);
  const eventId = oid(actor.eventId), admin = isAdmin(actor);
  if (selectedCompany && !admin) throw forbidden("Only an organizer can select another exhibitor.");
  const filter = admin ? (selectedCompany ? { eventId, companyId: oid(selectedCompany) } : { eventId }) : { eventId, companyId: oid(actor.companyId!) };
  const all = exportMode || !view;
  const needCounts = all || view === "overview" || view === "leads" || view === "history";
  const needDaily = all || view === "overview" || view === "attendance";
  const [rows, meetings, visitors, totalVisits, uniqueGroups, daily] = await Promise.all([
    all || view === "history" ? Interaction.find(filter).sort({ observedAt: -1 }).limit(exportMode ? 20001 : 500).lean() : Promise.resolve([]),
    all || view === "meetings" ? VisitMeeting.find(filter).sort({ createdAt: -1 }).limit(exportMode ? 20001 : 200).lean() : Promise.resolve([]),
    admin && !selectedCompany && (all || view === "registrations") ? Visitor.find({ eventId }, { accessHash: 0, badgeCode: 0, loginOtpHash: 0 }).sort({ createdAt: -1 }).limit(exportMode ? 20001 : 500).lean() : Promise.resolve([]),
    all ? Interaction.countDocuments(filter) : Promise.resolve(0),
    needCounts ? Interaction.aggregate<{ _id: { company: Types.ObjectId | null; visitor: Types.ObjectId; kind: string }; count: number }>([{ $match: filter }, { $group: { _id: { company: "$companyId", visitor: "$visitorId", kind: "$kind" }, count: { $sum: 1 } } }]) : Promise.resolve([]),
    needDaily ? Interaction.aggregate<{ day: string; kind: string; visits: number; uniqueVisitors: number; relationships: number }>([
      { $match: filter },
      { $group: { _id: { day: { $dateToString: { format: "%Y-%m-%d", date: "$observedAt", timezone: "Asia/Kolkata" } }, kind: "$kind", company: "$companyId", visitor: "$visitorId" }, count: { $sum: 1 } } },
      { $group: { _id: { day: "$_id.day", kind: "$_id.kind" }, visits: { $sum: "$count" }, relationships: { $sum: 1 }, visitors: { $addToSet: "$_id.visitor" } } },
      { $project: { _id: 0, day: "$_id.day", kind: "$_id.kind", visits: 1, relationships: 1, uniqueVisitors: { $size: "$visitors" } } }, { $sort: { day: 1, kind: 1 } },
    ]) : Promise.resolve([]),
  ]);
  if (exportMode && [rows, meetings, visitors].some((list) => list.length > 20000)) throw badRequest("Export exceeds 20,000 rows. Ask the organizer for a filtered export.");
  const newest = new Map<string, (typeof rows)[number]>();
  const sourceRows = exportMode ? rows : all || view === "leads" ? await Interaction.aggregate<(typeof rows)[number]>([
    { $match: { ...filter, kind: "booth" } }, { $sort: { observedAt: -1, _id: -1 } },
    { $group: { _id: { company: "$companyId", visitor: "$visitorId" }, row: { $first: "$$ROOT" } } },
    { $replaceRoot: { newRoot: "$row" } }, { $sort: { observedAt: -1, _id: -1 } }, { $limit: 500 },
  ]) : [];
  for (const row of sourceRows) if (row.kind === "booth" && !newest.has(`${row.companyId}:${row.visitorId}`)) newest.set(`${row.companyId}:${row.visitorId}`, row);
  const leadRows = [...newest.values()];
  const ids = [...new Set([...rows.map((r) => String(r.visitorId)), ...leadRows.map((r) => String(r.visitorId)), ...meetings.map((m) => String(m.visitorId))])];
  const followups = ids.length && (all || view === "leads" || view === "history") ? await LeadFollowup.find({ ...filter, visitorId: { $in: ids.map(oid) } }).lean() : [];
  const followupMap = new Map(followups.map((item) => [`${item.companyId}:${item.visitorId}`, item]));
  const contacts = ids.length ? await Visitor.find({ eventId, _id: { $in: ids.map(oid) } }, { name: 1, company: 1, designation: 1, email: 1, phone: 1, shareContact: 1, status: 1, source: 1, websiteRegistrationId: 1, rosterVerifiedAt: 1 }).lean() : [];
  const map = new Map(contacts.map((v) => [String(v._id), v]));
  const companies = ids.length || (admin && needCounts) ? await Company.find({ eventId }, { legalName: 1, displayName: 1 }).lean() : [];
  const names = new Map(companies.map((c) => [String(c._id), c.displayName || c.legalName]));
  const companyStats = new Map<string, { id: string; exhibitor: string; unique: number; total: number }>();
  for (const g of uniqueGroups) { if (g._id.kind !== "booth") continue; const id = String(g._id.company); const row = companyStats.get(id) ?? { id, exhibitor: names.get(id) ?? "Unavailable", unique: 0, total: 0 }; row.unique++; row.total += g.count; companyStats.set(id, row); }
  const counts = new Map(uniqueGroups.map((g) => [`${g._id.company}:${g._id.visitor}:${g._id.kind}`, g.count]));
  function contact(id: Types.ObjectId) {
    const candidate = map.get(String(id));
    const v = admin || candidate?.status === "approved" || (candidate?.source === "warpbay" && candidate.status === "pending") ? candidate : undefined;
    return { name: v?.name ?? "Unavailable visitor", company: v?.company ?? "", designation: v?.designation ?? "", verification: candidate?.status ?? "unavailable", websiteMatched: !!candidate?.websiteRegistrationId, email: admin || (v?.shareContact && v.status === "approved") ? displayEmail(v?.email) : "", phone: admin || (v?.shareContact && v.status === "approved") ? v?.phone ?? "" : "" };
  }
  function formatRow(r: (typeof rows)[number]) {
    const followup = followupMap.get(`${r.companyId}:${r.visitorId}`);
    return { id: String(r._id), visitorId: String(r.visitorId), companyId: r.companyId ? String(r.companyId) : "", ...contact(r.visitorId), exhibitor: names.get(String(r.companyId)) ?? "Entrance", hall: r.hall, stall: r.stall, kind: r.kind, observedAt: r.observedAt.toISOString(), receivedAt: r.createdAt.toISOString(), offline: r.offline, verifiedAtCapture: r.verifiedAtCapture ?? true, rating: r.rating, temperature: leadTemperature(r.rating), notes: r.notes, visits: counts.get(`${r.companyId}:${r.visitorId}:${r.kind}`) ?? 1, stage: followup?.stage ?? "new", nextAction: followup?.nextAction ?? "", followUpOn: followup?.followUpOn ?? "", followupVersion: followup?.version ?? 0 };
  }
  return { owner: scannerOwner(actor), admin, selectedCompany: selectedCompany ?? null, totalVisits, daily, companyStats: [...companyStats.values()].sort((a,b) => b.total - a.total), totalBoothVisits: uniqueGroups.filter((g) => g._id.kind === "booth").reduce((n,g) => n + g.count,0), totalEntranceScans: uniqueGroups.filter((g) => g._id.kind === "entrance").reduce((n,g) => n + g.count,0), uniqueBoothVisitors: new Set(uniqueGroups.filter((g) => g._id.kind === "booth").map((g) => String(g._id.visitor))).size,
    boothRelationships: uniqueGroups.filter((g) => g._id.kind === "booth").length, uniqueEntranceVisitors: uniqueGroups.filter((g) => g._id.kind === "entrance").length,
    repeatVisits: uniqueGroups.filter((g) => g._id.kind === "booth").reduce((n, g) => n + Math.max(0, g.count - 1), 0),
    visitors: visitors.map((v) => ({ id: String(v._id), name: v.name, email: displayEmail(v.email), company: v.company, status: v.status, source: v.source, websiteMatched: !!v.websiteRegistrationId, entranceVerified: !!v.rosterVerifiedAt, shareContact: !!v.shareContact })),
    rows: rows.map(formatRow), leads: leadRows.map(formatRow),
    meetings: meetings.map((m) => ({ id: String(m._id), ...contact(m.visitorId), exhibitor: names.get(String(m.companyId)) ?? "Unavailable", day: m.day, time: m.time, message: m.message, status: m.status })) };
}

const messageInput = z.object({ targetId: z.string().regex(/^[a-f0-9]{24}$/), requestId: z.string().uuid(), body: text(1000).min(1) });
function messageData(input: unknown) { const result = messageInput.safeParse(input); if (!result.success) throw badRequest("Enter a nonempty message of at most 1,000 characters."); return result.data; }
export async function sendVisitorMessage(access: unknown, input: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  if (visitor.status !== "approved") throw forbidden("Your visitor identity must be approved first.");
  const data = messageData(input), companyId = oid(data.targetId);
  if (!(await Company.exists({ _id: companyId, eventId: ev._id, status: "active", "marketing.publishConsent": true }))) throw notFound("This exhibitor is not available for messaging.");
  const filter = { eventId: ev._id, companyId, visitorId: visitor._id };
  const previous = await EngagementMessage.exists(filter);
  try { await EngagementMessage.create({ ...filter, sender: "visitor", requestId: data.requestId, body: data.body }); }
  catch (error) { if (duplicate(error)) return { saved: true }; throw error; }
  if (!previous) {
    try { await notifyCompany(ev._id, companyId, { title: "New visitor message", body: "A registered visitor has started a conversation. Open your visitor inbox to reply.", key: `visitor-message:${visitor._id}:${companyId}`, companyId, link: "/portal/visitor-leads/messages" }); }
    catch { console.warn("[engagement] Message saved; notification could not be queued."); }
  }
  return { saved: true };
}
export async function sendExhibitorMessage(actor: Actor, input: unknown) {
  assertExhibitor(actor);
  const data = messageData(input), filter = { eventId: oid(actor.eventId), companyId: oid(actor.companyId!), visitorId: oid(data.targetId) };
  if (!(await Visitor.exists({ _id: filter.visitorId, eventId: filter.eventId, status: "approved" }))) throw forbidden("The visitor is unavailable or their access was revoked.");
  if (!(await EngagementMessage.exists({ ...filter, sender: "visitor" }))) throw forbidden("Only visitors who initiated a conversation can receive exhibitor replies.");
  try { await EngagementMessage.create({ ...filter, sender: "exhibitor", requestId: data.requestId, body: data.body }); }
  catch (error) { if (duplicate(error)) return { saved: true }; throw error; }
  return { saved: true };
}
export async function staffMessages(actor: Actor) {
  assertExhibitor(actor);
  const filter = { eventId: oid(actor.eventId), companyId: oid(actor.companyId!) };
  const rows = await EngagementMessage.find(filter).sort({ createdAt: -1, _id: -1 }).limit(200).lean();
  const visitors = await Visitor.find({ eventId: filter.eventId, _id: { $in: rows.map((r) => r.visitorId) }, status: "approved" }, { name: 1, company: 1 }).lean();
  const names = new Map(visitors.map((v) => [String(v._id), `${v.name} · ${v.company}`]));
  return { messages: rows.filter((r) => names.has(String(r.visitorId))).reverse().map((r) => ({ id: String(r._id), targetId: String(r.visitorId), targetName: names.get(String(r.visitorId))!, sender: r.sender, body: r.body, at: r.createdAt.toISOString() })) };
}
export async function visitorMessages(access: unknown) {
  const { ev, visitor } = await visitorByAccess(access);
  if (visitor.status !== "approved") throw forbidden("Your visitor identity must be approved first.");
  const rows = await EngagementMessage.find({ eventId: ev._id, visitorId: visitor._id }).sort({ createdAt: -1, _id: -1 }).limit(200).lean();
  const companies = await Company.find({ eventId: ev._id, _id: { $in: rows.map((r) => r.companyId) }, status: "active" }, { legalName: 1, displayName: 1 }).lean();
  const names = new Map(companies.map((c) => [String(c._id), c.displayName || c.legalName]));
  return { messages: rows.filter((r) => names.has(String(r.companyId))).reverse().map((r) => ({ id: String(r._id), targetId: String(r.companyId), targetName: names.get(String(r.companyId))!, sender: r.sender, body: r.body, at: r.createdAt.toISOString() })) };
}
