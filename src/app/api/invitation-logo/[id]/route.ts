import { fileResponse, routeHandler } from "@/server/route";
import { Asset } from "@/server/models";
import { assertExhibitor, oid, resolveCompanyId } from "@/server/actor";
import { notFound } from "@/server/errors";
import { getStorage, isMissingStorageObject } from "@/server/storage";
import { assertAssetAvailable } from "@/server/services/assets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Same-origin bytes for Canvas: do not redirect to a signed R2 URL (which may taint Canvas).
export const GET = routeHandler<{ params: Promise<{ id: string }> }>(async (_req, actor, ctx) => {
  assertExhibitor(actor);
  const { id } = await ctx.params;
  const asset = await Asset.findOne({ _id: oid(id), eventId: oid(actor.eventId), companyId: resolveCompanyId(actor), kind: "logo", deletedAt: null, scanStatus: { $ne: "infected" }, mime: { $in: ["image/png", "image/jpeg"] }, size: { $gt: 0, $lte: 5 * 1024 * 1024 } }).lean();
  if (!asset) throw notFound();
  await assertAssetAvailable(asset);
  const body = await getStorage().getBuffer(asset.storageKey).catch((error: unknown) => {
    if (isMissingStorageObject(error)) throw notFound("The stored logo is missing. Please upload it again.");
    throw error;
  });
  return fileResponse(body, { filename: asset.originalName, contentType: asset.mime, length: body.length, inline: true });
});
