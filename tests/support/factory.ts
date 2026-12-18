import { randomUUID } from "node:crypto";
import { Membership, User, type EventDoc } from "@/server/models";
import { ensureEventSetup } from "@/server/services/event";
import { createExhibitorAccount } from "@/server/services/accounts";
import type { Actor } from "@/server/actor";
import type { Role, Scheme } from "@/lib/constants";
import { hashPassword } from "@/server/security/crypto";

let event: EventDoc | null = null;

export async function setupEvent() {
  if (!event) event = (await ensureEventSetup()).event;
  return event;
}

export async function makeAdmin(role: Extract<Role, "admin" | "super_admin" | "accounts" | "technical"> = "super_admin", password?: string): Promise<Actor> {
  const ev = await setupEvent();
  const email = `${role}-${randomUUID().slice(0, 8)}@example.com`;
  const u = await User.create({ email, name: `Test ${role}`, role, status: "active", passwordHash: password ? await hashPassword(password) : null });
  return { userId: u._id.toString(), role, email, name: u.name, eventId: ev._id.toString(), companyId: null };
}

export async function makeExhibitor(
  admin: Actor,
  opts: { scheme?: Scheme | null; area?: number; stallNumber?: string; hall?: string; companyName?: string } = {},
): Promise<Actor> {
  const ev = await setupEvent();
  const email = `exh-${randomUUID().slice(0, 8)}@example.com`;
  const res = await createExhibitorAccount(
    admin,
    opts.scheme === null
      ? { email, companyName: opts.companyName ?? "Demo Co" }
      : {
          email,
          companyName: opts.companyName ?? `Demo ${email.slice(4, 12)} Pvt Ltd`,
          stallNumber: opts.stallNumber ?? `S${Math.floor(Math.random() * 100000)}`,
          hall: opts.hall ?? "A",
          areaSqm: opts.area ?? 9,
          scheme: opts.scheme ?? "indoor_shell",
        },
    { sendInvite: false },
  );
  const user = await User.findById(res.userId).lean();
  await User.updateOne({ _id: res.userId }, { $set: { status: "active" } });
  const m = await Membership.findOne({ userId: res.userId }).lean();
  return { userId: res.userId, role: "exhibitor", email: user!.email, name: user!.name, eventId: ev._id.toString(), companyId: m!.companyId.toString() };
}

export function pdfBuffer(sizeBytes: number): Buffer {
  const head = Buffer.from("%PDF-1.4\n% test\n");
  const body = Buffer.alloc(Math.max(0, sizeBytes - head.length), 0x20);
  return Buffer.concat([head, body]);
}

export function pngBuffer(): Buffer {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
}
