import "server-only";
import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { AppError } from "@/server/errors";
import type { Actor } from "@/server/actor";

/** CSRF defence for non-Server-Action POSTs: the Origin must match this site. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) throw new AppError("Missing origin.", "forbidden", 403);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const allowed = new Set<string>();
  if (host) allowed.add(host.toLowerCase());
  if (process.env.APP_URL) {
    try {
      allowed.add(new URL(process.env.APP_URL).host.toLowerCase());
    } catch {
      /* ignore */
    }
  }
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new AppError("Bad origin.", "forbidden", 403);
  }
  if (!allowed.has(originHost)) throw new AppError("Cross-site request blocked.", "forbidden", 403);
}

export function routeHandler<Ctx>(fn: (req: Request, actor: Actor, ctx: Ctx) => Promise<Response>, opts: { sameOrigin?: boolean } = {}) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    try {
      if (opts.sameOrigin) assertSameOrigin(req);
      await connectDb();
      const actor = await requireActor();
      return await fn(req, actor, ctx);
    } catch (err) {
      if (err instanceof AppError) return NextResponse.json({ error: err.message, code: err.code, fieldErrors: err.fieldErrors }, { status: err.status, headers: { "Cache-Control": "no-store" } });
      console.error("[route-error]", err instanceof Error ? `${err.name}: ${err.message}` : "unknown");
      return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
    }
  };
}

export function fileResponse(body: Buffer | ReadableStream, opts: { filename: string; contentType: string; inline?: boolean; length?: number }) {
  const isPdf = opts.contentType === "application/pdf";
  const headers: Record<string, string> = {
    "Content-Type": opts.contentType,
    "Content-Disposition": contentDispositionHeader(opts.filename, !!opts.inline),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    // PDFs: no sandbox so the browser's built-in viewer can render them; everything else is fully sandboxed.
    "Content-Security-Policy": isPdf
      ? "default-src 'none'; object-src 'self'; frame-ancestors 'none'"
      : "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox",
  };
  if (opts.length !== undefined) headers["Content-Length"] = String(opts.length);
  const payload: BodyInit = Buffer.isBuffer(body) ? new Uint8Array(body.buffer as ArrayBuffer, body.byteOffset, body.byteLength) : (body as ReadableStream);
  return new Response(payload, { status: 200, headers });
}

function contentDispositionHeader(filename: string, inline: boolean) {
  const safe = filename.replace(/[^A-Za-z0-9._ -]/g, "_").slice(0, 120) || "download";
  return `${inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}
