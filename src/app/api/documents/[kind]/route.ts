import { fileResponse, routeHandler } from "@/server/route";
import { documentAvailability } from "@/server/services/clearance";
import { renderBonafidePdf, renderPossessionPdf } from "@/server/pdf/documents";
import { notFound, badRequest } from "@/server/errors";
import { oid, resolveCompanyId } from "@/server/actor";
import { audit } from "@/server/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeHandler<{ params: Promise<{ kind: string }> }>(async (req, actor, ctx) => {
  const { kind } = await ctx.params;
  if (kind !== "possession" && kind !== "bonafide") throw notFound();
  const url = new URL(req.url);
  const companyId = resolveCompanyId(actor, url.searchParams.get("companyId"));
  const d = await documentAvailability(actor.eventId, companyId.toString());
  const doc = d.documents.find((x) => x.kind === kind)!;
  if (!doc.available) throw badRequest(kind === "possession" ? "Stall possession has not been authorized yet." : "The certificate has not been issued yet.");
  const pdf =
    kind === "possession"
      ? await renderPossessionPdf(oid(actor.eventId), companyId, doc.number)
      : await renderBonafidePdf(oid(actor.eventId), companyId, doc.number, d.clearance?.bonafideReleased?.at ?? null);
  await audit(actor, `document.${kind}_downloaded`, { type: "document", id: kind, companyId });
  const filename = `${doc.number ?? kind}-${kind === "possession" ? "stall-possession-authorization" : "bonafide-exhibitor-certificate"}.pdf`;
  return fileResponse(pdf, { filename, contentType: "application/pdf", length: pdf.length, inline: url.searchParams.get("inline") === "1" });
});
