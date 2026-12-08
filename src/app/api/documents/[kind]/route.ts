import { fileResponse, routeHandler } from "@/server/route";
import { getOfficialDocument } from "@/server/services/official-documents";
import { notFound } from "@/server/errors";
import { resolveCompanyId } from "@/server/actor";
import { audit } from "@/server/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeHandler<{ params: Promise<{ kind: string }> }>(async (req, actor, ctx) => {
  const { kind } = await ctx.params;
  if (kind !== "possession" && kind !== "bonafide") throw notFound();
  const url = new URL(req.url);
  const companyId = resolveCompanyId(actor, url.searchParams.get("companyId"));
  const { pdf, filename } = await getOfficialDocument(actor.eventId, companyId.toString(), kind);
  await audit(actor, `document.${kind}_downloaded`, { type: "document", id: kind, companyId });
  return fileResponse(pdf, { filename, contentType: "application/pdf", length: pdf.length, inline: url.searchParams.get("inline") === "1" });
});
