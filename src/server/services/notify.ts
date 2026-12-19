import { Types } from "mongoose";
import { Membership, Notification, User, type UserDoc } from "@/server/models";
import { enqueue, kickOutbox } from "@/server/messaging/outbox";
import { renderEmail } from "@/server/messaging/templates";

export interface NotifyPayload {
  title: string;
  body: string;
  /** App-relative link, e.g. /portal/furniture */
  link?: string;
  /** Optional email button label. Defaults to "Open Exhibitor Portal". */
  ctaLabel?: string;
  /** Unique key; repeated notifications with the same key are ignored (per user). */
  key: string;
  email?: boolean;
  category?: "transactional" | "marketing";
  companyId?: string | Types.ObjectId | null;
  documentKind?: "possession" | "bonafide";
  documentIssuedAt?: Date;
}

async function deliver(eventId: Types.ObjectId, users: Pick<UserDoc, "_id" | "email" | "status">[], p: NotifyPayload) {
  for (const u of users) {
    if (u.status === "deactivated") continue;
    const ikey = `${p.key}:${u._id.toString()}`;
    try {
      await Notification.updateOne(
        { idempotencyKey: ikey },
        {
          $setOnInsert: {
            eventId,
            userId: u._id,
            companyId: p.companyId ? new Types.ObjectId(String(p.companyId)) : null,
            title: p.title,
            body: p.body,
            link: p.link ?? "",
            readAt: null,
            idempotencyKey: ikey,
          },
        },
        { upsert: true },
      );
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && (err as { code: number }).code === 11000)) throw err;
    }
    if (p.email !== false) {
      const { text, html } = renderEmail({
        heading: p.title,
        paragraphs: [p.body],
        cta: p.link
          ? { label: p.ctaLabel ?? "Open Exhibitor Portal", path: p.link }
          : undefined,
      });
      await enqueue({
        channel: "email",
        to: u.email,
        subject: p.title,
        text,
        html,
        category: p.category ?? "transactional",
        template: p.key.split(":")[0],
        idempotencyKey: `email:${ikey}`,
        eventId,
        companyId: p.companyId ?? null,
        userId: u._id,
        documentKind: p.documentKind,
        documentIssuedAt: p.documentIssuedAt,
      });
    }
  }
  await kickOutbox();
}

export async function notifyAdmins(eventId: string | Types.ObjectId, p: NotifyPayload) {
  const admins = await User.find({ role: { $in: ["admin", "super_admin"] }, status: "active" }, { email: 1, status: 1 }).lean<UserDoc[]>();
  await deliver(new Types.ObjectId(String(eventId)), admins, p);
}

export async function notifyDepartment(eventId: string | Types.ObjectId, role: "technical" | "accounts", p: NotifyPayload) {
  const users = await User.find({ role, status: "active" }, { email: 1, status: 1 }).lean<UserDoc[]>();
  await deliver(new Types.ObjectId(String(eventId)), users, p);
}

export async function notifyCompany(eventId: string | Types.ObjectId, companyId: string | Types.ObjectId, p: NotifyPayload) {
  const evId = new Types.ObjectId(String(eventId));
  const members = await Membership.find({ eventId: evId, companyId: new Types.ObjectId(String(companyId)) }, { userId: 1 }).lean();
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) } }, { email: 1, status: 1 }).lean<UserDoc[]>();
  await deliver(evId, users, { ...p, companyId });
}

export async function listNotifications(userId: string, limit = 30) {
  return Notification.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(limit).lean();
}

export async function unreadCount(userId: string) {
  return Notification.countDocuments({ userId: new Types.ObjectId(userId), readAt: null });
}

export async function markNotificationsRead(userId: string, ids?: string[]) {
  const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId), readAt: null };
  if (ids?.length) filter._id = { $in: ids.filter((i) => Types.ObjectId.isValid(i)).map((i) => new Types.ObjectId(i)) };
  await Notification.updateMany(filter, { $set: { readAt: new Date() } });
}