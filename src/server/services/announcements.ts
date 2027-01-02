import { Types } from "mongoose";
import { z } from "zod";
import { Announcement, Company, Membership, ModuleSubmission, Notification, Outbox, Stall, User, type AnnouncementDoc, type CompanyDoc, type UserDoc } from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { invalid } from "@/server/errors";
import { enqueue, kickOutbox } from "@/server/messaging/outbox";
import { renderEmail } from "@/server/messaging/templates";
import { MODULE_KEYS, MODULE_LABELS, MODULE_PATHS, type ModuleKey } from "@/lib/constants";
import { applicability, requiresApproval } from "./modules";
import { REMINDER_SEND_FILTERS, matchesReminderFilter, type ReminderExhibitor, type ReminderStatus } from "@/lib/reminder-filters";

const announcementInput = z.object({
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(3).max(5000),
  category: z.enum(["transactional", "marketing"]),
  audience: z.enum(["all", "selected"]),
  companyIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(2000).default([]),
  channels: z.array(z.enum(["in_app", "email", "whatsapp"])).min(1, { error: "Choose at least one channel" }),
  /** Idempotency key from the compose form so double-clicks never send twice. */
  requestId: z.string().min(8).max(64),
});

export type AnnouncementInput = z.input<typeof announcementInput>;

async function recipientsFor(eventId: Types.ObjectId, audience: "all" | "selected", companyIds: string[]) {
  const q: Record<string, unknown> = { eventId, status: "active" };
  if (audience === "selected") q._id = { $in: companyIds.map((i) => new Types.ObjectId(i)) };
  const companies = await Company.find(q).lean<CompanyDoc[]>();
  const members = await Membership.find({ eventId, companyId: { $in: companies.map((c) => c._id) } }).lean();
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) }, status: { $ne: "deactivated" } }).lean<UserDoc[]>();
  const userByCompany = new Map<string, UserDoc[]>();
  for (const m of members) {
    const u = users.find((x) => x._id.equals(m.userId));
    if (!u) continue;
    const k = m.companyId.toString();
    userByCompany.set(k, [...(userByCompany.get(k) ?? []), u]);
  }
  return { companies, userByCompany };
}

async function fanOut(
  _actor: Actor,
  ann: AnnouncementDoc,
  companies: CompanyDoc[],
  userByCompany: Map<string, UserDoc[]>,
  link: string,
) {
  let recipients = 0;
  let skippedOptOut = 0;
  for (const c of companies) {
    if (ann.category === "marketing" && c.marketing?.commsOptOut) {
      skippedOptOut++;
      continue;
    }
    recipients++;
    const users = userByCompany.get(c._id.toString()) ?? [];
    for (const u of users) {
      if (ann.channels.includes("in_app")) {
        await Notification.updateOne(
          { idempotencyKey: `ann:${ann._id}:${u._id}` },
          { $setOnInsert: { eventId: ann.eventId, userId: u._id, companyId: c._id, title: ann.title, body: ann.body, link, readAt: null, idempotencyKey: `ann:${ann._id}:${u._id}` } },
          { upsert: true },
        );
      }
      if (ann.channels.includes("email")) {
        const { text, html } = renderEmail({ heading: ann.title, paragraphs: ann.body.split(/\n{2,}/), cta: { label: "Open Portal", path: link }, footerNote: ann.category === "marketing" ? "You can opt out of marketing messages in your portal profile." : undefined });
        await enqueue({ channel: "email", to: u.email, subject: ann.title, text, html, category: ann.category, template: ann.kind, idempotencyKey: `ann-email:${ann._id}:${u._id}`, eventId: ann.eventId, companyId: c._id, userId: u._id, announcementId: ann._id });
      }
    }
    if (ann.channels.includes("whatsapp") && c.contact?.phone) {
      await enqueue({ channel: "whatsapp", to: c.contact.phone, text: `${ann.title}\n\n${ann.body}`, category: ann.category, template: ann.kind, idempotencyKey: `ann-wa:${ann._id}:${c._id}`, eventId: ann.eventId, companyId: c._id, announcementId: ann._id });
    }
  }
  await Announcement.updateOne({ _id: ann._id }, { $set: { recipients, skippedOptOut } });
  await kickOutbox();
  return { recipients, skippedOptOut };
}

export async function sendAnnouncement(actor: Actor, input: AnnouncementInput) {
  assertAdmin(actor);
  const s = announcementInput.safeParse(input);
  if (!s.success) throw invalid(s.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const d = s.data;
  if (d.audience === "selected" && d.companyIds.length === 0) throw invalid([{ path: "companyIds", message: "Select at least one exhibitor." }]);
  const eventId = oid(actor.eventId);
  // Idempotency: one announcement per (admin, compose-form request id); a double submit returns the first.
  const requestKey = `${actor.userId}:${d.requestId}`;
  const existing = await Announcement.findOne({ eventId, requestKey }).lean<AnnouncementDoc>();
  if (existing) return { id: existing._id.toString(), recipients: existing.recipients, skippedOptOut: existing.skippedOptOut, duplicate: true };
  let created;
  try {
    created = await Announcement.create({
      requestKey,
      eventId,
      kind: "announcement",
      title: d.title,
      body: d.body,
      category: d.category,
      audience: d.audience,
      companyIds: d.companyIds.map((i) => new Types.ObjectId(i)),
      channels: d.channels,
      createdBy: oid(actor.userId),
      createdByName: actor.name,
    });
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && (e as { code: number }).code === 11000) {
      const dup = await Announcement.findOne({ eventId, requestKey }).lean<AnnouncementDoc>();
      return { id: dup!._id.toString(), recipients: dup!.recipients, skippedOptOut: dup!.skippedOptOut, duplicate: true };
    }
    throw e;
  }
  const ann = created.toObject() as AnnouncementDoc;
  const { companies, userByCompany } = await recipientsFor(eventId, d.audience, d.companyIds);
  const res = await fanOut(actor, ann, companies, userByCompany, "/portal/notifications");
  await audit(actor, "communication.announcement_sent", { type: "announcement", id: ann._id }, { ...res, category: d.category, channels: d.channels });
  return { id: ann._id.toString(), ...res, duplicate: false };
}

/** Read the same persisted form statuses for the preview and the actual send. */
async function reminderRows(eventId: Types.ObjectId, companies: CompanyDoc[], userByCompany: Map<string, UserDoc[]>): Promise<ReminderExhibitor[]> {
  const companyIds = companies.map((c) => c._id);
  const [stalls, subs] = await Promise.all([
    Stall.find({ eventId, companyId: { $in: companyIds } }, { companyId: 1, scheme: 1, hall: 1, stallNumber: 1 }).lean(),
    ModuleSubmission.find({ eventId, companyId: { $in: companyIds } }, { companyId: 1, module: 1, status: 1 }).lean(),
  ]);
  const stallBy = new Map(stalls.map((s) => [s.companyId.toString(), s]));
  const statusBy = new Map(subs.map((s) => [`${s.companyId}:${s.module}`, s.status]));
  return companies.map<ReminderExhibitor>((c) => {
    const id = c._id.toString();
    const stall = stallBy.get(id) ?? null;
    const statuses = {} as Record<ModuleKey, ReminderStatus>;
    for (const formKey of MODULE_KEYS) {
      const applicable = applicability(formKey, stall);
      const status = statusBy.get(`${id}:${formKey}`) ?? "not_started";
      statuses[formKey] = applicable !== "applicable" ? applicable
        : status === "submitted" && requiresApproval(formKey) ? "pending_review" : status;
    }
    return {
      id, name: c.displayName || c.legalName,
      emails: [...new Set((userByCompany.get(id) ?? []).map((u) => u.email))],
      hall: stall?.hall ?? "", stall: stall?.stallNumber ?? "", scheme: stall?.scheme ?? "", statuses,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listReminderExhibitors(actor: Actor): Promise<ReminderExhibitor[]> {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const { companies, userByCompany } = await recipientsFor(eventId, "all", []);
  return reminderRows(eventId, companies, userByCompany);
}

const reminderInput = z.object({
  audience: z.enum(["all", "selected"]),
  companyIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(2000),
  channels: z.array(z.enum(["in_app", "email", "whatsapp"])).min(1, { error: "Choose at least one channel" }),
  statusFilter: z.enum(REMINDER_SEND_FILTERS).default("pending"),
  note: z.string().optional(),
});

/** Reminder for one form, limited to the chosen companies and their current actionable status. */
export async function sendModuleReminder(actor: Actor, module: ModuleKey, input: { audience: "all" | "selected"; companyIds: string[]; channels: ("in_app" | "email" | "whatsapp")[]; statusFilter?: string; note?: string }) {
  assertAdmin(actor);
  if (!MODULE_KEYS.includes(module)) throw invalid([{ path: "module", message: "Unknown form." }]);
  const parsed = reminderInput.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const d = parsed.data;
  if (d.audience === "selected" && !d.companyIds.length) throw invalid([{ path: "companyIds", message: "Select at least one matching exhibitor." }]);
  const eventId = oid(actor.eventId);
  const { companies, userByCompany } = await recipientsFor(eventId, d.audience, d.companyIds);
  const rows = await reminderRows(eventId, companies, userByCompany);
  const eligible = new Set(rows.filter((row) => matchesReminderFilter(row.statuses[module], d.statusFilter)).map((row) => row.id));
  const targets = companies.filter((c) => eligible.has(c._id.toString()));
  const skippedNoLongerMatching = (d.audience === "selected" ? new Set(d.companyIds).size : companies.length) - targets.length;
  if (!targets.length) return { recipients: 0, skippedOptOut: 0, skippedNoLongerMatching };
  const title = `Reminder: ${MODULE_LABELS[module]} is pending`;
  const body = `Please complete and submit ${MODULE_LABELS[module]} in the exhibitor portal.${d.note?.trim() ? `\n\n${d.note.trim().slice(0, 1000)}` : ""}`;
  const ann = (
    await Announcement.create({
      eventId,
      kind: "reminder",
      title,
      body,
      category: "transactional",
      audience: d.audience,
      companyIds: targets.map((c) => c._id),
      channels: d.channels,
      module,
      createdBy: oid(actor.userId),
      createdByName: actor.name,
    })
  ).toObject() as AnnouncementDoc;
  const res = await fanOut(actor, ann, targets, userByCompany, `/portal/${MODULE_PATHS[module]}`);
  await audit(actor, "communication.reminder_sent", { type: "announcement", id: ann._id }, { module, statusFilter: d.statusFilter, skippedNoLongerMatching, ...res });
  return { ...res, skippedNoLongerMatching };
}

export async function listAnnouncements(actor: Actor, limit = 50) {
  assertAdmin(actor);
  return Announcement.find({ eventId: oid(actor.eventId) }).sort({ createdAt: -1 }).limit(limit).lean<AnnouncementDoc[]>();
}

export async function outboxStats(actor: Actor, announcementId?: string) {
  assertAdmin(actor);
  const match: Record<string, unknown> = announcementId ? { eventId: oid(actor.eventId) } : { $or: [{ eventId: oid(actor.eventId) }, { eventId: null }] };
  if (announcementId) match.announcementId = oid(announcementId);
  const rows = await Outbox.aggregate<{ _id: { channel: string; status: string }; n: number }>([{ $match: match }, { $group: { _id: { channel: "$channel", status: "$status" }, n: { $sum: 1 } } }]);
  return rows.map((r) => ({ channel: r._id.channel, status: r._id.status, count: r.n }));
}

export async function listOutbox(actor: Actor, filter: { status?: string; page?: number; recipient?: string; template?: string }) {
  assertAdmin(actor);
  const q: Record<string, unknown> = { $or: [{ eventId: oid(actor.eventId) }, { eventId: null }] };
  if (filter.status && ["pending", "processing", "sent", "simulated", "failed", "skipped"].includes(filter.status)) q.status = filter.status;
  if (filter.recipient) q.to = filter.recipient.trim().toLowerCase().slice(0, 254);
  if (filter.template === "invite" || filter.template === "reset" || filter.template === "file-recovery") q.template = filter.template;
  const page = Math.max(1, filter.page ?? 1);
  const [items, total] = await Promise.all([
    Outbox.find(q, { html: 0, text: 0 }).sort({ createdAt: -1 }).skip((page - 1) * 50).limit(50).lean(),
    Outbox.countDocuments(q),
  ]);
  return { items, total, page, pageSize: 50 };
}
