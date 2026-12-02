// Only the existing QR verification route is allowed as a login continuation.
const VERIFY_PATH = "/admin/verify";
const KEYS = ["n", "v", "t"] as const;
const BASE = "https://internal.invalid";

export function safeVerifyReturn(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048 ||
      !/^\/admin\/verify(?:\?|$)/.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE || url.pathname !== VERIFY_PATH || url.hash) return null;
    const params = new URLSearchParams();
    for (const key of url.searchParams.keys()) {
      if (!KEYS.some((allowed) => allowed === key)) return null;
    }
    for (const key of KEYS) {
      const values = url.searchParams.getAll(key);
      if (values.length > 1) return null;
      if (values.length === 1) {
        const item = values[0];
        if (item.length > 256 || /[\u0000-\u001f\u007f]/.test(item)) return null;
        params.set(key, item);
      }
    }
    const query = params.toString();
    return query ? `${VERIFY_PATH}?${query}` : VERIFY_PATH;
  } catch {
    return null;
  }
}

export function verifyReturnFromParams(sp: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const key of KEYS) {
    const value = sp[key];
    if (value !== undefined) params.set(key, typeof value === "string" && value.length <= 256 ? value : "");
  }
  return safeVerifyReturn(`${VERIFY_PATH}?${params.toString()}`) ?? VERIFY_PATH;
}

export function withVerifyReturn(path: "/login" | "/account/password", value: unknown): string {
  const target = safeVerifyReturn(value);
  return target ? `${path}?${new URLSearchParams({ callbackUrl: target })}` : path;
}
