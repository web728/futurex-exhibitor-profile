import { AppError } from "@/server/errors";

function httpOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch { return null; }
}

/** Fetch Metadata headers cannot be set by browser JavaScript. An opaque Origin
 * (e.g. after a no-referrer login navigation) is acceptable ONLY when the
 * browser independently identifies the request as same-origin. */
export function assertRequestOrigin(req: Request, appUrl?: string) {
  const site = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  const raw = req.headers.get("origin")?.trim();
  if (site && site !== "same-origin") {
    throw new AppError("Cross-site request blocked.", "forbidden", 403);
  }
  if (!raw || raw === "null") {
    if (site === "same-origin") return;
    throw new AppError(raw ? "Bad origin." : "Missing origin.", "forbidden", 403);
  }
  const origin = httpOrigin(raw);
  if (!origin || origin !== raw) throw new AppError("Bad origin.", "forbidden", 403);
  const allowed = [httpOrigin(req.url), appUrl ? httpOrigin(appUrl) : null];
  if (!allowed.includes(origin)) throw new AppError("Cross-site request blocked.", "forbidden", 403);
}
