
import "server-only";

import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { AppError } from "@/server/errors";
import type { Actor } from "@/server/actor";

/**
 * Normalize a valid HTTP(S) origin.
 */
function normalizeOrigin(value: string | null): string | null {
  if (!value) return null;

  try {
    const url = new URL(value.trim());

    if (
      url.protocol !== "http:" &&
      url.protocol !== "https:"
    ) {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * CSRF defence for non-Server-Action POST requests.
 *
 * Explicitly reject invalid, opaque and cross-site origins.
 * Support localhost and configured production deployments.
 */
export function assertSameOrigin(req: Request) {
  const rawOrigin = req.headers.get("origin");

  const fetchSite = req.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();

  if (fetchSite === "cross-site") {
    throw new AppError(
      "Cross-site request blocked.",
      "forbidden",
      403,
    );
  }

  if (!rawOrigin) {
    throw new AppError(
      "Missing origin.",
      "forbidden",
      403,
    );
  }

  const origin = normalizeOrigin(rawOrigin);

  if (!origin) {
    throw new AppError(
      "Bad origin.",
      "forbidden",
      403,
    );
  }

  const allowed = new Set<string>();

  // Current request origin.
  const requestOrigin = normalizeOrigin(req.url);

  if (requestOrigin) {
    allowed.add(requestOrigin);
  }

  // Explicitly configured application origin.
  const configuredOrigin = normalizeOrigin(
    process.env.APP_URL ?? null,
  );

  if (configuredOrigin) {
    allowed.add(configuredOrigin);
  }

  if (!allowed.has(origin)) {
    throw new AppError(
      "Cross-site request blocked.",
      "forbidden",
      403,
    );
  }
}

export function routeHandler<Ctx>(
  fn: (
    req: Request,
    actor: Actor,
    ctx: Ctx,
  ) => Promise<Response>,
  opts: { sameOrigin?: boolean } = {},
) {
  return async (
    req: Request,
    ctx: Ctx,
  ): Promise<Response> => {
    try {
      if (opts.sameOrigin) {
        assertSameOrigin(req);
      }

      await connectDb();

      const actor = await requireActor();

      return await fn(req, actor, ctx);
    } catch (err) {
      if (err instanceof AppError) {
        return NextResponse.json(
          {
            error: err.message,
            code: err.code,
            fieldErrors: err.fieldErrors,
          },
          {
            status: err.status,
            headers: {
              "Cache-Control": "no-store",
            },
          },
        );
      }

      console.error(
        "[route-error]",
        err instanceof Error
          ? `${err.name}: ${err.message}`
          : "unknown",
      );

      return NextResponse.json(
        {
          error: "Something went wrong.",
        },
        {
          status: 500,
          headers: {
            "Cache-Control": "no-store",
          },
        },
      );
    }
  };
}

export function fileResponse(
  body: Buffer | ReadableStream,
  opts: {
    filename: string;
    contentType: string;
    inline?: boolean;
    length?: number;
  },
) {
  const isPdf =
    opts.contentType === "application/pdf";

  const headers: Record<string, string> = {
    "Content-Type": opts.contentType,

    "Content-Disposition":
      contentDispositionHeader(
        opts.filename,
        !!opts.inline,
      ),

    "Cache-Control": "private, no-store",

    "X-Content-Type-Options": "nosniff",

    "Content-Security-Policy": isPdf
      ? "default-src 'none'; object-src 'self'; frame-ancestors 'none'"
      : "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox",
  };

  if (opts.length !== undefined) {
    headers["Content-Length"] = String(opts.length);
  }

  const payload: BodyInit = Buffer.isBuffer(body)
    ? new Uint8Array(
        body.buffer as ArrayBuffer,
        body.byteOffset,
        body.byteLength,
      )
    : (body as ReadableStream);

  return new Response(payload, {
    status: 200,
    headers,
  });
}

function contentDispositionHeader(
  filename: string,
  inline: boolean,
) {
  const safe =
    filename
      .replace(/[^A-Za-z0-9._ -]/g, "_")
      .slice(0, 120) || "download";

  return `${inline ? "inline" : "attachment"}; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
}
