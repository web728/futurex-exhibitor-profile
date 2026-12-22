import { NextResponse } from "next/server";
import { routeHandler } from "@/server/route";
import { uploadAsset } from "@/server/services/assets";
import { activeUnlock, lockState } from "@/server/services/modules";
import { getConfig } from "@/server/services/event";
import { ASSET_KINDS, type AssetKind } from "@/lib/constants";
import { badRequest, locked } from "@/server/errors";
import { oid } from "@/server/actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODULE_FOR: Partial<Record<AssetKind, "catalogue" | "design">> = { logo: "catalogue", brochure: "catalogue", video: "catalogue", product_photo: "catalogue", design_pdf: "design" };

export const POST = routeHandler(
  async (req, actor) => {
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > 105 * 1024 * 1024) throw badRequest("File too large.");
    let fd: FormData;
    try { fd = await req.formData(); }
    catch { throw badRequest("The upload request could not be read. Select the file again and retry."); }
    const kind = String(fd.get("kind") ?? "") as AssetKind;
    if (!(ASSET_KINDS as readonly string[]).includes(kind)) throw badRequest("Unknown upload type.");
    const file = fd.get("file");
    if (!file || typeof file === "string") throw badRequest("No file received.");
    const companyId = actor.role === "exhibitor" ? actor.companyId : (String(fd.get("companyId") ?? "") || null);
    // Exhibitor uploads respect the owning form's deadline lock.
    const mod = MODULE_FOR[kind];
    if (actor.role === "exhibitor" && mod && actor.companyId) {
      const cfg = await getConfig(actor.eventId);
      const ls = await lockState(cfg, oid(actor.eventId), oid(actor.companyId), mod);
      if (ls.locked && !(await activeUnlock(oid(actor.eventId), oid(actor.companyId), mod))) throw locked();
    }
    const data = Buffer.from(await file.arrayBuffer());
    const asset = await uploadAsset(actor, { kind, filename: file.name, data, companyId });
    return NextResponse.json({ asset: { id: asset._id.toString(), name: asset.originalName, size: asset.size, mime: asset.mime } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  },
  { sameOrigin: true },
);
