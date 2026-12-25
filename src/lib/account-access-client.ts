import type { FormState } from "@/components/form-bits";

export type AccountOperation = "login" | "forgot" | "reset" | "invite" | "change" | "logout";

/** Stable endpoint: never serialize a build-specific Server Action reference. */
export async function submitAccountAccess(operation: AccountOperation, form: FormData, token?: string): Promise<FormState> {
  try {
    const fields: Record<string, string> = {};
    for (const key of ["email", "password", "confirm", "current", "callbackUrl"]) {
      const value = form.get(key);
      if (typeof value === "string") fields[key] = value;
    }
    const response = await fetch("/api/account-access", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, operation, token }),
    });
    const result: unknown = await response.json();
    if (result && typeof result === "object" && "ok" in result && typeof result.ok === "boolean") return result as FormState;
  } catch { /* Do not replay a possibly completed password mutation. */ }
  return { ok: false, error: operation === "reset" || operation === "change" || operation === "invite"
    ? "Connection interrupted. Try signing in with the new password before submitting again."
    : "Connection interrupted. Please check your connection and try again." };
}
