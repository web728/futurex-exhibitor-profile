import { z } from "zod";
import { Asset, CatalogueItem, Event, EventConfig, type CatalogueItemDoc, type EventConfigDoc } from "@/server/models";
import { assertAdmin, assertSuperAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest, conflict, invalid, notFound } from "@/server/errors";
import { MODULE_KEYS } from "@/lib/constants";
import { contactEntrySchema, faqEntrySchema, scheduleEntrySchema, serviceEntrySchema } from "@/lib/schemas";
import { parseISTLocal, toISTLocalInput } from "@/lib/dates";
import { rupeesToPaise } from "@/lib/money";
import { safeHttpsUrl } from "@/lib/sanitize";
import { getConfig, termsVersionStamp } from "./event";

function issues(e: z.ZodError) {
  return e.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}

async function applyUpdate(actor: Actor, expectedVersion: number, set: Record<string, unknown>, action: string, details: Record<string, unknown>) {
  assertSuperAdmin(actor);
  const res = await EventConfig.updateOne(
    { eventId: oid(actor.eventId), version: expectedVersion },
    { $set: { ...set, updatedBy: oid(actor.userId) }, $inc: { version: 1 } },
  );
  if (res.matchedCount !== 1) throw conflict("Settings were changed by someone else. Reload and try again.");
  await audit(actor, action, { type: "config", id: actor.eventId }, details);
  return { version: expectedVersion + 1 };
}

const rupees = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, { error: "Enter an amount (max 2 decimals)" });

const optionalUsd = z.union([rupees, z.literal("")]).optional();
const usdMinor = (value: string) => value === "" ? null : rupeesToPaise(value);

export async function updateRates(actor: Actor, expectedVersion: number, input: { gstPercent: string; singlePhase: string; threePhase: string; deposit: string; singlePhaseUSD?: string; threePhaseUSD?: string; depositUSD?: string; indoorMaxHeightFeet: string; maxLimitedAdmins: string }) {
  const s = z
    .object({
      gstPercent: z.string().trim().regex(/^\d{1,2}(\.\d{1,2})?$/, { error: "GST % like 18 or 18.5" }),
      singlePhase: rupees,
      threePhase: rupees,
      deposit: rupees,
      singlePhaseUSD: optionalUsd,
      threePhaseUSD: optionalUsd,
      depositUSD: optionalUsd,
      indoorMaxHeightFeet: z.string().trim().regex(/^\d{1,2}(\.\d)?$/, { error: "Height in feet" }),
      maxLimitedAdmins: z.string().trim().regex(/^\d{1,2}$/, { error: "Whole number" }),
    })
    .safeParse(input);
  if (!s.success) throw invalid(issues(s.error));
  const gstBps = Math.round(Number(s.data.gstPercent) * 100);
  return applyUpdate(
    actor,
    expectedVersion,
    {
      gstBps,
      "power.singlePhasePaisePerKw": rupeesToPaise(s.data.singlePhase),
      "power.threePhasePaisePerKw": rupeesToPaise(s.data.threePhase),
      depositPaise: rupeesToPaise(s.data.deposit),
      ...(s.data.singlePhaseUSD !== undefined ? { "power.singlePhaseCentsPerKw": usdMinor(s.data.singlePhaseUSD) } : {}),
      ...(s.data.threePhaseUSD !== undefined ? { "power.threePhaseCentsPerKw": usdMinor(s.data.threePhaseUSD) } : {}),
      ...(s.data.depositUSD !== undefined ? { depositCents: usdMinor(s.data.depositUSD) } : {}),
      indoorMaxHeightFeet: Number(s.data.indoorMaxHeightFeet),
      maxLimitedAdmins: Number(s.data.maxLimitedAdmins),
    },
    "config.rates_updated",
    { gstBps, ...s.data },
  );
}

/** Deadlines are entered as IST datetime-local strings; empty = no published deadline. */
export async function updateDeadlines(actor: Actor, expectedVersion: number, input: Record<string, string>) {
  const set: Record<string, Date | null> = {};
  const errors: { path: string; message: string }[] = [];
  for (const k of MODULE_KEYS) {
    const v = (input[k] ?? "").trim();
    if (!v) set[`deadlines.${k}`] = null;
    else {
      const d = parseISTLocal(v);
      if (!d) errors.push({ path: k, message: "Invalid date/time" });
      else set[`deadlines.${k}`] = d;
    }
  }
  if (errors.length) throw invalid(errors);
  return applyUpdate(actor, expectedVersion, set, "config.deadlines_updated", Object.fromEntries(Object.entries(set).map(([k, v]) => [k, v?.toISOString() ?? null])));
}

/** Extend earlier published deadlines; never shorten later deadlines or lock open forms. */
export async function extendFormDeadlines(actor: Actor, expectedVersion: number, value: string) {
  assertSuperAdmin(actor);
  const deadline = parseISTLocal(value);
  if (!deadline || toISTLocalInput(deadline) !== value || deadline <= new Date()) {
    throw badRequest("Choose a valid future date and time (IST).");
  }
  const config = await getConfig(actor.eventId);
  if (config.version !== expectedVersion) throw conflict("Settings were changed by someone else. Reload and try again.");
  const set: Record<string, Date> = {};
  for (const key of MODULE_KEYS) {
    const previous = config.deadlines?.[key];
    if (previous && new Date(previous) < deadline) set[`deadlines.${key}`] = deadline;
  }
  const extended = Object.keys(set).length;
  if (extended) {
    await applyUpdate(actor, expectedVersion, set, "config.deadlines_extended", { extended, deadline: deadline.toISOString() });
  }
  return { extended };
}

const bandSchema = z.object({
  minArea: z.number().positive(),
  maxArea: z.number().positive(),
  table: z.number().int().min(0).max(100),
  chair: z.number().int().min(0).max(100),
  spotlight: z.number().int().min(0).max(100),
  dustbin: z.number().int().min(0).max(100),
  socket: z.number().int().min(0).max(100),
  provisional: z.boolean(),
});

export async function updateShellBands(actor: Actor, expectedVersion: number, bands: unknown) {
  const s = z.array(bandSchema).max(30).safeParse(bands);
  if (!s.success) throw invalid(issues(s.error));
  const sorted = [...s.data].sort((a, b) => a.minArea - b.minArea);
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].minArea > sorted[i].maxArea) throw invalid([{ path: `bands.${i}`, message: "Min area must not exceed max area" }]);
    if (i > 0 && sorted[i].minArea <= sorted[i - 1].maxArea) throw invalid([{ path: `bands.${i}`, message: "Area bands overlap" }]);
  }
  return applyUpdate(actor, expectedVersion, { shellBands: sorted }, "config.shell_bands_updated", { bands: sorted.length });
}

export async function updateTerms(actor: Actor, expectedVersion: number, key: "design" | "general", input: { title: string; body: string }) {
  const s = z.object({ title: z.string().trim().min(3).max(200), body: z.string().trim().min(20).max(20000) }).safeParse(input);
  if (!s.success) throw invalid(issues(s.error));
  const now = new Date();
  // A new version is issued on every change; existing declarations keep the version they accepted.
  return applyUpdate(actor, expectedVersion, { [`terms.${key}`]: { version: termsVersionStamp(now), title: s.data.title, body: s.data.body, updatedAt: now } }, "config.terms_updated", { key });
}

export async function updateList(actor: Actor, expectedVersion: number, list: "contacts" | "services" | "faq" | "schedule", items: unknown) {
  const schema = { contacts: contactEntrySchema, services: serviceEntrySchema, faq: faqEntrySchema, schedule: scheduleEntrySchema }[list];
  const s = z.array(schema).max(200).safeParse(items);
  if (!s.success) throw invalid(issues(s.error));
  let value: unknown[] = s.data;
  if (list === "schedule") {
    value = (s.data as z.infer<typeof scheduleEntrySchema>[])
      .map((e) => {
        const start = e.start ? parseISTLocal(e.start) : null;
        const end = e.end ? parseISTLocal(e.end) : null;
        if ((e.start && !start) || (e.end && !end)) throw invalid([{ path: "schedule", message: `Invalid date for "${e.label}"` }]);
        if (start && end && end < start) throw invalid([{ path: "schedule", message: `"${e.label}" ends before it starts` }]);
        return { label: e.label, category: e.category, start, end, allDay: false, notes: e.notes };
      })
      // Keep the schedule chronological regardless of entry order.
      .sort((a, b) => ((a.start ?? a.end)?.getTime() ?? Infinity) - ((b.start ?? b.end)?.getTime() ?? Infinity));
  }
  if (list === "contacts" || list === "services") {
    for (const e of value as { published: boolean; verified: boolean; name: string; website?: string }[]) {
      if (e.published && !e.verified) throw invalid([{ path: list, message: `"${e.name}" must be marked verified before it can be published.` }]);
      if (e.website && !safeHttpsUrl(e.website)) throw invalid([{ path: list, message: `Website for "${e.name}" must be an https:// address.` }]);
    }
  }
  return applyUpdate(actor, expectedVersion, { [list]: value }, `config.${list}_updated`, { count: value.length });
}

export async function updateVenue(actor: Actor, expectedVersion: number, input: { mapUrl: string; venueNotes: string; supportEmail: string; tagline: string }) {
  const mapUrl = input.mapUrl.trim() ? safeHttpsUrl(input.mapUrl) : null;
  if (input.mapUrl.trim() && !mapUrl) throw invalid([{ path: "mapUrl", message: "Map link must be an https:// address." }]);
  const supportEmail = input.supportEmail.trim().toLowerCase() || null;
  if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) throw invalid([{ path: "supportEmail", message: "Invalid email." }]);
  return applyUpdate(
    actor,
    expectedVersion,
    { "map.url": mapUrl, "map.venueNotes": input.venueNotes.slice(0, 1000), supportEmail, "branding.tagline": input.tagline.slice(0, 200) },
    "config.venue_updated",
    { mapUrl, supportEmail },
  );
}

/**
 * Exhibition dates (IST calendar dates), daily visitor hours and whether the operational schedule is confirmed.
 * Dates live on the Event; hours/status on the config. Both changes are audited.
 */
export async function updateEventSettings(actor: Actor, expectedVersion: number, input: { startDate: string; endDate: string; visitorOpen: string; visitorClose: string; scheduleStatus: string }) {
  assertSuperAdmin(actor);
  const s = z
    .object({
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Enter a start date" }),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Enter an end date" }),
      visitorOpen: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter an opening time" }),
      visitorClose: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter a closing time" }),
      scheduleStatus: z.enum(["provisional", "confirmed"]),
    })
    .safeParse(input);
  if (!s.success) throw invalid(issues(s.error));
  const start = new Date(`${s.data.startDate}T00:00:00+05:30`);
  const end = new Date(`${s.data.endDate}T23:59:59+05:30`);
  if (end < start) throw invalid([{ path: "endDate", message: "End date must be on or after the start date" }]);
  if (s.data.visitorClose <= s.data.visitorOpen) throw invalid([{ path: "visitorClose", message: "Closing time must be after opening time" }]);
  await Event.updateOne({ _id: oid(actor.eventId) }, { $set: { startDate: start, endDate: end } });
  return applyUpdate(
    actor,
    expectedVersion,
    { visitorHours: { open: s.data.visitorOpen, close: s.data.visitorClose }, scheduleStatus: s.data.scheduleStatus },
    "config.event_settings_updated",
    { ...s.data },
  );
}

// ---------------------------------------------------------------------------
// Furniture catalogue
// ---------------------------------------------------------------------------

export async function listCatalogue(eventId: string, includeDisabled = true) {
  const q: Record<string, unknown> = { eventId: oid(eventId) };
  if (!includeDisabled) q.enabled = true;
  return CatalogueItem.find(q).sort({ order: 1, name: 1 }).lean<CatalogueItemDoc[]>();
}

const itemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).default(""),
  priceINR: rupees,
  priceUSD: optionalUsd,
  enabled: z.boolean(),
});

export async function saveCatalogueItem(actor: Actor, input: { id?: string; name: string; description: string; priceINR: string; priceUSD?: string; enabled: boolean }) {
  assertSuperAdmin(actor);
  const s = itemSchema.safeParse(input);
  if (!s.success) throw invalid(issues(s.error));
  const eventId = oid(actor.eventId);
  const data = { name: s.data.name, description: s.data.description, unitPricePaise: rupeesToPaise(s.data.priceINR), ...(s.data.priceUSD !== undefined ? { unitPriceCents: usdMinor(s.data.priceUSD) } : {}), enabled: s.data.enabled };
  if (input.id) {
    const r = await CatalogueItem.updateOne({ _id: oid(input.id), eventId }, { $set: data });
    if (r.matchedCount !== 1) throw notFound();
    await audit(actor, "catalogue.item_updated", { type: "catalogue_item", id: input.id }, data);
    return input.id;
  }
  const last = await CatalogueItem.findOne({ eventId }).sort({ order: -1 }).lean();
  const doc = await CatalogueItem.create({ ...data, eventId, order: (last?.order ?? 0) + 1, defaultImage: "/furniture/generic.svg", imageCredit: "Representative illustration" });
  await audit(actor, "catalogue.item_created", { type: "catalogue_item", id: doc._id }, data);
  return doc._id.toString();
}

export async function moveCatalogueItem(actor: Actor, id: string, direction: "up" | "down") {
  assertSuperAdmin(actor);
  const eventId = oid(actor.eventId);
  const items = await CatalogueItem.find({ eventId }).sort({ order: 1, name: 1 }).lean<CatalogueItemDoc[]>();
  const idx = items.findIndex((i) => i._id.toString() === id);
  if (idx < 0) throw notFound();
  const swap = direction === "up" ? idx - 1 : idx + 1;
  if (swap < 0 || swap >= items.length) return;
  const reordered = [...items];
  [reordered[idx], reordered[swap]] = [reordered[swap], reordered[idx]];
  await Promise.all(reordered.map((it, i) => CatalogueItem.updateOne({ _id: it._id }, { $set: { order: i + 1 } })));
  await audit(actor, "catalogue.reordered", { type: "catalogue_item", id }, { direction });
}

export async function setCatalogueImage(actor: Actor, id: string, assetId: string | null) {
  assertSuperAdmin(actor);
  const eventId = oid(actor.eventId);
  if (assetId) {
    const a = await Asset.findOne({ _id: oid(assetId), eventId, kind: "catalogue_image" }).lean();
    if (!a) throw badRequest("Upload the image first.");
  }
  const r = await CatalogueItem.updateOne(
    { _id: oid(id), eventId },
    { $set: { imageAssetId: assetId ? oid(assetId) : null, imageCredit: assetId ? "Image supplied by organizer" : "Representative illustration" } },
  );
  if (r.matchedCount !== 1) throw notFound();
  await audit(actor, "catalogue.image_set", { type: "catalogue_item", id }, { assetId });
}

export async function getConfigForAdmin(actor: Actor): Promise<EventConfigDoc> {
  assertAdmin(actor);
  const cfg = await EventConfig.findOne({ eventId: oid(actor.eventId) }).lean<EventConfigDoc>();
  if (!cfg) throw notFound();
  return cfg;
}
