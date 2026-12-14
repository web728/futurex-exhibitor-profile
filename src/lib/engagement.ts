/** A badge is opaque; it never embeds a visitor's personal details or portal credential. */
export const BADGE_PATTERN = /^FXV1\.[A-Za-z0-9_-]{32}$/;
export const ACCESS_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export function leadTemperature(rating: number): string {
  return rating >= 4 ? "Hot" : rating >= 3 ? "Warm" : rating > 0 ? "Cold" : "Unrated";
}
export function keywordScore(interest: string, description: string): number {
  const terms = new Set(interest.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  const words = new Set(description.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  return [...terms].filter((term) => words.has(term)).length;
}
export function dayInZone(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  return ["year", "month", "day"].map((type) => parts.find((p) => p.type === type)?.value).join("-");
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
  const value = dot / Math.sqrt(aa * bb);
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}
export function scanBucket(observedAt: Date): number { return Math.floor(observedAt.getTime() / 15000); }

/** visitor badge provider OMI 2027 sample uses five tab-delimited fields. This is a format check, not authentication. */
export const WARP_BAY_PREFIX = "5OM&IIE27WB";
export function parseWarpBayBadge(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 700) return null;
  const fields = raw.trim().split("\t");
  if (fields.length !== 5) return null;
  const [code, id, name, designation, company] = fields.map((field) => field.trim());
  if (!/^5OM&IIE27WB[A-Z0-9]{4,32}$/i.test(code) || !/^[a-f0-9]{24}$/i.test(id)) return null;
  const safe = (value: string, max: number) => value.length <= max && ![...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  if (!name || !company || !safe(name, 120) || !safe(designation, 100) || !safe(company, 160)) return null;
  return { code: code.toUpperCase(), id: id.toUpperCase(), name, designation, company };
}
export function isSupportedVisitorBadge(raw: unknown): raw is string {
  return typeof raw === "string" && (BADGE_PATTERN.test(raw) || !!parseWarpBayBadge(raw));
}
