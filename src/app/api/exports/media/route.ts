import { Readable } from "node:stream";
import { fileResponse, routeHandler } from "@/server/route";
import { buildMediaZip } from "@/server/services/media-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = routeHandler(
  async (req, actor) => {
    const fd = await req.formData();
    const ids = fd.getAll("ids").map(String);
    const scope = String(fd.get("scope") ?? "all");
    const { stream, files, unavailable } = await buildMediaZip(actor, scope === "selected" ? ids : "all", fd.get("onlyConsented") === "on", req.signal);
    const response = fileResponse(Readable.toWeb(stream as Readable) as ReadableStream, { filename: `media-export${unavailable ? "-partial" : ""}-${new Date().toISOString().slice(0, 10)}.zip`, contentType: "application/zip" });
    response.headers.set("X-Media-Exported", String(files));
    response.headers.set("X-Media-Unavailable", String(unavailable));
    return response;
  },
  { sameOrigin: true },
);
