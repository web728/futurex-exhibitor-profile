/**
 * Spreadsheet formula injection guard (OWASP CSV injection). Any string beginning with a
 * formula trigger is prefixed with a single quote so spreadsheet apps treat it as text.
 */
const FORMULA_TRIGGERS = /^[=+\-@\t\r\n＝＋－＠]/;

export function escapeSpreadsheetCell<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  return FORMULA_TRIGGERS.test(value) ? `'${value}` : value;
}

/** Safe filename for storage metadata and Content-Disposition. */
export function sanitizeFilename(name: string, fallback = "file"): string {
  const base = (name ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/[^A-Za-z0-9._ -]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export function contentDisposition(filename: string, inline = false): string {
  const safe = sanitizeFilename(filename);
  const encoded = encodeURIComponent(safe);
  return `${inline ? "inline" : "attachment"}; filename="${safe.replace(/"/g, "")}"; filename*=UTF-8''${encoded}`;
}

/** Accept only absolute https URLs without credentials. Returns normalized URL or null. Never fetched server-side. */
export function safeHttpsUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (trimmed.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!url.hostname.includes(".")) return null;
  return url.toString();
}

/** Accepts http(s) website addresses typed without protocol, normalizes to https where missing. */
export function normalizeWebsite(input: string | null | undefined): string | null {
  if (!input) return null;
  const t = input.trim();
  if (!t) return null;
  const withProto = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withProto);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Escape a user-supplied string for safe use in a RegExp (search boxes). */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SECRET_KEYS = /pass(word)?|token|secret|hash|authorization|cookie|apikey|api_key/i;

/** Remove secret-looking keys before logging or writing audit details. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth]";
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEYS.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}
