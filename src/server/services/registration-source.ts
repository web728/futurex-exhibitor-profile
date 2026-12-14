import { z } from "zod";
import { AppError } from "@/server/errors";

const profile = z.object({
  matched: z.literal(true), registrationId: z.string().regex(/^[a-f0-9]{24}$/i),
  name: z.string().min(1).max(120), company: z.string().min(1).max(160),
  designation: z.string().max(100), email: z.string().email().max(254),
  phone: z.string().max(60), interests: z.string().max(500), shareContact: z.boolean(),
});
const roster = z.object({
  rows: z.array(z.object({ id: z.string(), name: z.string(), company: z.string(), designation: z.string(), email: z.string(), phone: z.string(), providerStatus: z.string(), submittedAt: z.string() })).max(100),
  nextCursor: z.string().nullable(),
});

export function registrationSourceEnabled(eventId: string) {
  return !!process.env.FUTUREX_VISITOR_SOURCE_URL && (process.env.FUTUREX_VISITOR_SYNC_SECRET?.length ?? 0) >= 32 &&
    process.env.FUTUREX_VISITOR_SOURCE_EVENT_ID === eventId;
}
async function sourceRequest(eventId: string, body: object): Promise<unknown> {
  if (!registrationSourceEnabled(eventId)) throw new AppError("Website registration link is not configured for this event.", "bad_request", 503);
  try {
    const url = new URL(process.env.FUTUREX_VISITOR_SOURCE_URL!);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("Invalid source URL");
    const response = await fetch(url, { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(4500),
      headers: { Authorization: `Bearer ${process.env.FUTUREX_VISITOR_SYNC_SECRET}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error("Source request failed");
    return await response.json();
  } catch {
    throw new AppError("Website registration lookup temporarily unavailable. Your scan can be retried; no registration data was changed.", "bad_request", 503);
  }
}
type BadgeIdentity = {id: string; name: string; company: string; designation: string};
export async function lookupWebsiteRegistration(eventId: string, badge: BadgeIdentity) {
  if (!registrationSourceEnabled(eventId) || process.env.FUTUREX_WARPBAY_ID_CONFIRMED !== "true") return null;
  return checkWebsiteRegistration(eventId, badge);
}
export async function checkWebsiteRegistration(eventId: string, badge: BadgeIdentity) {
  const data = await sourceRequest(eventId, { action: "lookup", id: badge.id, name: badge.name, company: badge.company, designation: badge.designation });
  if (z.object({matched: z.literal(false)}).safeParse(data).success) return null;
  const parsed = profile.safeParse(data);
  if (!parsed.success) throw new AppError("Website registration response could not be validated. Retry or contact the organizer.", "bad_request", 503);
  return parsed.data;
}
export async function listWebsiteRegistrations(eventId: string, cursor?: string) {
  const result = roster.safeParse(await sourceRequest(eventId, { action: "list", cursor }));
  if (!result.success) throw new AppError("Website registration list could not be validated.", "bad_request", 503);
  return result.data;
}
