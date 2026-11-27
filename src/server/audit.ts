import { Types } from "mongoose";
import { AuditEvent } from "@/server/models";
import { redact } from "@/lib/sanitize";
import type { Actor } from "./actor";

export async function audit(
  actor: Actor | null,
  action: string,
  target: { type: string; id?: string | Types.ObjectId | null; companyId?: string | Types.ObjectId | null },
  details: Record<string, unknown> = {},
) {
  try {
    await AuditEvent.create({
      eventId: actor?.eventId ? new Types.ObjectId(actor.eventId) : null,
      actorId: actor ? new Types.ObjectId(actor.userId) : null,
      actorRole: actor?.role ?? "system",
      actorEmail: actor?.email ?? "",
      action,
      targetType: target.type,
      targetId: target.id ? String(target.id) : "",
      companyId: target.companyId ? new Types.ObjectId(String(target.companyId)) : null,
      details: redact(details) as Record<string, unknown>,
      ip: actor?.ip ?? "",
    });
  } catch (err) {
    // Auditing must never break the user operation, but failures must be visible to operators.
    console.error("[audit] failed to write audit event", action, err instanceof Error ? err.message : "");
  }
}
