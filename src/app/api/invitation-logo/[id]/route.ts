import { fileResponse, routeHandler } from "@/server/route";
import { Asset } from "@/server/models";
import { assertExhibitor, oid, resolveCompanyId } from "@/server/actor";
import { notFound } from "@/server/errors";
import { getStorage } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Same-origin bytes for Canvas: do not redirect to a signed R2 URL (which may taint Canvas).
export const GET = routeHandler<{ params: Promise<{ id: string }> }>(async (_req, actor, ctx) => {
  assertExhibitor(actor);
  const { id } = await ctx.params;
  const asset = await Asset.findOne({ _id: oid(id), eventId: oid(actor.eventId), companyId: resolveCompanyId(actor), kind: "logo", deletedAt: null, scanStatus: { $ne: "infected" }, mime: { $in: ["image/png", "image/jpeg"] }, size: { $gt: 0, $lte: 5 * 1024 * 1024 } }).lean();
  if (!asset) throw notFound();
  const body = await getStorage().getBuffer(asset.storageKey);
  return fileResponse(body, { filename: asset.originalName, contentType: asset.mime, length: body.length, inline: true });
});
