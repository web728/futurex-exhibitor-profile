import "server-only";
import { connectDb } from "@/server/db";
import { requireActor } from "@/server/session";
import { toActionError } from "@/server/errors";
import type { Actor } from "@/server/actor";
import type { FieldError } from "@/lib/schemas";

export type Result<T = unknown> = { ok: true; data: T; message?: string } | { ok: false; error: string; code?: string; fieldErrors?: FieldError[] };

/** Wrap a Server Action body: authenticate, run, and turn errors into a safe serialisable result. */
export async function run<T>(fn: (actor: Actor) => Promise<T>, opts: { allowPasswordChange?: boolean; allowDepartment?: boolean; message?: string } = {}): Promise<Result<T>> {
  try {
    await connectDb();
    const actor = await requireActor({ allowPasswordChange: opts.allowPasswordChange, allowDepartment: opts.allowDepartment });
    const data = await fn(actor);
    return { ok: true, data, message: opts.message };
  } catch (err) {
    // Next.js control-flow errors (redirect/notFound) must propagate.
    if (err && typeof err === "object" && "digest" in err && typeof (err as { digest: unknown }).digest === "string" && (err as { digest: string }).digest.startsWith("NEXT_")) throw err;
    return toActionError(err);
  }
}

/** JSON-safe clone: ObjectIds → hex strings, Dates → ISO strings. */
export function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}
