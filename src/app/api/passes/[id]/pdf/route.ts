import { fileResponse, routeHandler } from "@/server/route";
import { getPass } from "@/server/services/passes";
import { renderPassPdf } from "@/server/pdf/documents";
import { Clearance } from "@/server/models";
import { exitIsReleased } from "@/lib/clearance-state";
import { badRequest } from "@/server/errors";
import { isAdmin } from "@/server/actor";
import { audit } from "@/server/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeHandler<{ params: Promise<{ id: string }> }>(async (req, actor, ctx) => {
  const { id } = await ctx.params;
  const pass = await getPass(actor, id);
  // Exhibitors only get copies of currently approved passes; admins can print any state (marked NOT VALID).
  if (!isAdmin(actor) && pass.status !== "approved") throw badRequest("The pass is not approved.");
  if (pass.type === "exit" && pass.status === "approved" && !exitIsReleased(await Clearance.findOne({ eventId: pass.eventId, companyId: pass.companyId }).lean())) throw badRequest("Exit clearance withdrawn or pending.");
  const pdf = await renderPassPdf(pass);
  await audit(actor, "pass.pdf_downloaded", { type: "pass", id: pass._id, companyId: pass.companyId }, { version: pass.version });
  return fileResponse(pdf, { filename: `${pass.passNumber}-v${pass.version}.pdf`, contentType: "application/pdf", length: pdf.length, inline: new URL(req.url).searchParams.get("inline") === "1" });
});
