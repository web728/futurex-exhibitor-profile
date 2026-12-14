import { routeHandler } from "@/server/route";
import { badRequest } from "@/server/errors";
import { assertEngagementEnabled } from "@/server/engagement-enabled";
import { assertAdmin, isAdmin } from "@/server/actor";
import { captureScan, lookupBadge, scannerOwner, setVisitorStatus, decideMeeting, importWarpBayRoster, sendExternalVisitorAccess, saveLeadFollowup, staffMessages, sendExhibitorMessage, setWebsiteContactSharing } from "@/server/services/engagement";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { checkWebsiteRegistration, listWebsiteRegistrations } from "@/server/services/registration-source";
import { parseWarpBayBadge } from "@/lib/engagement";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export const GET = routeHandler(async (_req, actor) => {
  assertEngagementEnabled();
  return Response.json({ owner: scannerOwner(actor), mode: isAdmin(actor) ? "entrance" : "booth" }, { headers });
});
export const POST = routeHandler(async (req, actor) => {
  assertEngagementEnabled();
  const raw = await req.text();
  if (raw.length > 120000) throw badRequest("Request is too large.");
  let data;
  try { data = JSON.parse(raw); } catch { throw badRequest("Invalid request."); }
  if (!data || typeof data !== "object") throw badRequest("Invalid request.");
  await consumeRateLimit("staff-engagement", actor.userId, 240, 60);
  if (data.action === "website-roster") {
    assertAdmin(actor);
    await consumeRateLimit("website-roster-read", actor.userId, 30, 60);
    if (data.cursor !== undefined && (typeof data.cursor !== "string" || !/^[a-f0-9]{24}$/i.test(data.cursor))) throw badRequest("Invalid registration cursor.");
    return Response.json(await listWebsiteRegistrations(actor.eventId, data.cursor), { headers });
  }
  if (data.action === "website-badge-check") {
    assertAdmin(actor);
    await consumeRateLimit("website-badge-check", actor.userId, 30, 60);
    const badge = parseWarpBayBadge(data.badge);
    if (!badge) throw badRequest("Paste the complete decoded visitor badge provider QR value.");
    const match = await checkWebsiteRegistration(actor.eventId, badge);
    return Response.json({ matched: !!match }, { headers });
  }
  if (data.action === "lookup") return Response.json(await lookupBadge(actor, data.badge), { headers });
  if (data.action === "scan") return Response.json(await captureScan(actor, data), { headers });
  if (data.action === "messages") return Response.json(await staffMessages(actor), { headers });
  if (data.action === "send-message") return Response.json(await sendExhibitorMessage(actor, data), { headers });
  if (data.action === "lead-followup") return Response.json(await saveLeadFollowup(actor, data), { headers });
  if (data.action === "warpbay-import") return Response.json(await importWarpBayRoster(actor, data), { headers });
  if (data.action === "website-contact-sharing" && typeof data.id === "string") await setWebsiteContactSharing(actor, data.id, data.status);
  else if (data.action === "external-access" && typeof data.id === "string") await sendExternalVisitorAccess(actor, data.id);
  else if (data.action === "visitor-status" && typeof data.id === "string") await setVisitorStatus(actor, data.id, data.status);
  else if (data.action === "meeting-status" && typeof data.id === "string") await decideMeeting(actor, data.id, data.status);
  else throw badRequest("Unknown action.");
  return Response.json({ saved: true }, { headers });
}, { sameOrigin: true });
