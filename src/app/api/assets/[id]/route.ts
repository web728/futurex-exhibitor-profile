import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { fileResponse, routeHandler } from "@/server/route";
import { assertAssetAvailable, getAuthorizedAsset } from "@/server/services/assets";
import { getStorage, isMissingStorageObject } from "@/server/storage";
import { audit } from "@/server/audit";
import { notFound } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeHandler<{ params: Promise<{ id: string }> }>(async (req, actor, ctx) => {
  const { id } = await ctx.params;
  const asset = await getAuthorizedAsset(actor, id);
  const inline = new URL(req.url).searchParams.get("inline") === "1" && ["image/png", "image/jpeg", "application/pdf", "video/mp4"].includes(asset.mime);
  const imagePreview = inline && asset.mime.startsWith("image/");
  await assertAssetAvailable(asset);
  const storage = getStorage();
  if (asset.kind !== "catalogue_image") await audit(actor, "asset.downloaded", { type: "asset", id: asset._id, companyId: asset.companyId }, { kind: asset.kind });
  // Image previews stay same-origin so the private storage hostname cannot be blocked by page CSP.
  // Larger PDF/video previews and downloads may use signed storage URLs to avoid buffering.
  const signed = imagePreview ? null : await storage.signedDownloadUrl(asset.storageKey, asset.originalName, asset.mime, 300, inline);
  if (signed) return NextResponse.redirect(signed, { status: 302, headers: { "Cache-Control": "no-store" } });
  const stream = await storage.getStream(asset.storageKey).catch((error: unknown) => {
    if (isMissingStorageObject(error)) throw notFound("The stored file is missing. Please upload the original again or contact the organizer.");
    throw error;
  });
  return fileResponse(Readable.toWeb(stream) as ReadableStream, { filename: asset.originalName, contentType: asset.mime, inline, length: asset.size });
}, { allowDepartment: true });
