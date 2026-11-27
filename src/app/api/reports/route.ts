import { fileResponse, routeHandler } from "@/server/route";
import { generateReport, type ReportScope } from "@/server/reports/render";
import { badRequest } from "@/server/errors";
import { assertAdmin } from "@/server/actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parse(params: { get(k: string): string | null; getAll(k: string): string[] }) {
  const key = params.get("key") ?? "";
  const format = params.get("format") === "pdf" ? "pdf" : "xlsx";
  const scopeKind = params.get("scope") ?? "consolidated";
  let scope: ReportScope;
  if (scopeKind === "individual") scope = { kind: "individual", companyId: params.get("companyId") ?? "" };
  else if (scopeKind === "selected") scope = { kind: "selected", companyIds: params.getAll("ids").map(String) };
  else scope = { kind: "consolidated" };
  if (!/^[a-z_]{2,40}$/.test(key)) throw badRequest("Unknown report.");
  return { key, format: format as "pdf" | "xlsx", scope };
}

async function respond(actor: Parameters<typeof generateReport>[0], p: ReturnType<typeof parse>) {
  assertAdmin(actor);
  const r = await generateReport(actor, p.key, p.scope, p.format);
  return fileResponse(r.body, { filename: r.filename, contentType: r.contentType, length: r.body.length });
}

/** GET for simple links (individual / consolidated). */
export const GET = routeHandler(async (req, actor) => respond(actor, parse(new URL(req.url).searchParams)));

/** POST (form) for selected scopes with many ids; origin-checked. */
export const POST = routeHandler(
  async (req, actor) => {
    const fd = await req.formData();
    return respond(actor, parse({ get: (k) => (fd.get(k) === null ? null : String(fd.get(k))), getAll: (k) => fd.getAll(k).map(String) }));
  },
  { sameOrigin: true },
);
