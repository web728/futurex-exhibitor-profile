export function wordCount(text: string | null | undefined): number {
  if (!text) return 0;
  const t = text.trim();
  if (!t) return 0;
  return t.split(/\s+/u).length;
}

export const FASCIA_MAX_CHARS = 30;
export const FASCIA_ALLOWED = /^[A-Z0-9 &.,\-'()/+]*$/;

/** Upper-case and collapse whitespace. */
export function normalizeFascia(input: string): string {
  return input.toUpperCase().replace(/\s+/g, " ").trim();
}

export function fasciaNonSpaceLength(input: string): number {
  return input.replace(/\s+/g, "").length;
}

export type FasciaCheck = { ok: true; value: string } | { ok: false; error: string };

export function validateFascia(raw: string): FasciaCheck {
  const value = normalizeFascia(raw ?? "");
  if (!value) return { ok: false, error: "Enter the name to print on the fascia." };
  if (!FASCIA_ALLOWED.test(value)) {
    return { ok: false, error: "Use letters, numbers, spaces and & . , - ' ( ) / + only. Logos and symbols are not allowed." };
  }
  const n = fasciaNonSpaceLength(value);
  if (n > FASCIA_MAX_CHARS) {
    return { ok: false, error: `Maximum ${FASCIA_MAX_CHARS} characters excluding spaces (currently ${n}). Use a standard abbreviation.` };
  }
  return { ok: true, value };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmail(email: string): boolean {
  return EMAIL_RE.test(email) && email.length <= 254;
}
