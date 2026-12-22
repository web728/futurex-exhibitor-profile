import type { FieldError } from "@/lib/schemas";

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: "forbidden" | "not_found" | "validation" | "conflict" | "locked" | "rate_limited" | "unauthenticated" | "bad_request" | "unavailable",
    public readonly status: number,
    public readonly fieldErrors: FieldError[] = [],
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const forbidden = (msg = "You do not have permission to do this.") => new AppError(msg, "forbidden", 403);
export const unauthenticated = (msg = "Please sign in.") => new AppError(msg, "unauthenticated", 401);
export const notFound = (msg = "Not found.") => new AppError(msg, "not_found", 404);
export const conflict = (msg = "A newer version of this record exists. Your request was not applied. Review the latest saved version before trying again.") => new AppError(msg, "conflict", 409);
export const locked = (msg = "This form is locked because the deadline has passed. Contact the organizer to request an unlock.") =>
  new AppError(msg, "locked", 423);
export const rateLimited = (msg = "Too many attempts. Please wait and try again.") => new AppError(msg, "rate_limited", 429);
export const badRequest = (msg: string) => new AppError(msg, "bad_request", 400);
export const invalid = (fieldErrors: FieldError[], msg = "Please correct the highlighted fields.") => new AppError(msg, "validation", 422, fieldErrors);

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string; code?: string; fieldErrors?: FieldError[] };

/** Convert thrown errors into a serialisable result for Server Actions; unknown errors are not leaked. */
export function toActionError(err: unknown): { ok: false; error: string; code?: string; fieldErrors?: FieldError[] } {
  if (err instanceof AppError) return { ok: false, error: err.message, code: err.code, fieldErrors: err.fieldErrors };
  // Mongo duplicate key
  if (err && typeof err === "object" && "code" in err && (err as { code: unknown }).code === 11000) {
    return { ok: false, error: "A record with the same unique value already exists.", code: "conflict" };
  }
  console.error("[action-error]", err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
  return { ok: false, error: "Something went wrong. Please try again.", code: "internal" };
}
