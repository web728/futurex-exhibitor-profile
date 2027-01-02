import { NextResponse } from "next/server";
import { routeHandler } from "@/server/route";
import { reuploadMissingAsset } from "@/server/services/file-recovery";
import { badRequest } from "@/server/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const POST = routeHandler(async (req, actor) => {
  if (Number(req.headers.get("content-length") || 0) > 105 * 1024 * 1024) throw badRequest("File too large.");
  let form: FormData;
  try { form = await req.formData(); } catch { throw badRequest("The upload could not be read. Please try again."); }
  const file = form.get("file");
  const id = String(form.get("assetId") ?? "");
  if (!file || typeof file === "string" || !file.size || file.size > 100 * 1024 * 1024 || !/^[a-f0-9]{24}$/i.test(id)) throw badRequest("Select a valid file.");
  const result = await reuploadMissingAsset(actor, id, Buffer.from(await file.arrayBuffer()), file.name, String(form.get("companyId") || "") || undefined);
  return NextResponse.json({ message: result.alreadyAvailable ? "This file is already available." : result.reviewRequired ? "File re-uploaded. Stall design is awaiting review." : "File re-uploaded successfully." }, { headers: { "Cache-Control": "no-store" } });
}, { sameOrigin: true });
