import { fileResponse, routeHandler } from "@/server/route";
import { assertExhibitor, oid, resolveCompanyId } from "@/server/actor";
import { Stall } from "@/server/models";
import { forbidden } from "@/server/errors";
import { canDownloadShellSpecifications } from "@/lib/download-resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeHandler(async (req, actor) => {
  assertExhibitor(actor);
  const stall = await Stall.findOne({ eventId: oid(actor.eventId), companyId: resolveCompanyId(actor) }, { scheme: 1 }).lean();
  if (!canDownloadShellSpecifications(stall?.scheme)) throw forbidden("This resource is only available to Shell Scheme exhibitors.");
  const { pdfBase64, previewBase64, previewMime } = await import("@/server/resources/shell-specification-data");
  const preview = new URL(req.url).searchParams.get("preview") === "1";
  const body = Buffer.from(preview ? previewBase64 : pdfBase64, "base64");
  return fileResponse(body, {
    filename: preview ? "shell-specifications-preview.png" : "OMI_2027_Shell_Scheme_Stall_Specifications.pdf",
    contentType: preview ? previewMime : "application/pdf",
    inline: preview,
    length: body.length,
  });
});
