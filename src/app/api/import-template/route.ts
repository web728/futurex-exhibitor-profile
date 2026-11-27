import { fileResponse, routeHandler } from "@/server/route";
import { importTemplateXlsx } from "@/server/services/accounts";
import { assertAdmin } from "@/server/actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = routeHandler(async (_req, actor) => {
  assertAdmin(actor);
  const buf = await importTemplateXlsx();
  return fileResponse(buf, { filename: "exhibitor-import-template.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", length: buf.length });
});
