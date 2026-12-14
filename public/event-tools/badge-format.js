const native = /^FXV1\.[A-Za-z0-9_-]{32}$/;
export function parseWarpBayBadge(raw) {
  if (typeof raw !== "string" || raw.length > 700) return null;
  const fields = raw.trim().split("\t");
  if (fields.length !== 5) return null;
  const [code, id, name, designation, company] = fields.map((field) => field.trim());
  if (!/^5OM&IIE27WB[A-Z0-9]{4,32}$/i.test(code) || !/^[a-f0-9]{24}$/i.test(id)) return null;
  const safe = (value, max) => value.length <= max && ![...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  if (!name || !company || !safe(name, 120) || !safe(designation, 100) || !safe(company, 160)) return null;
  return { code: code.toUpperCase(), id: id.toUpperCase(), name, designation, company };
}
export function isSupportedVisitorBadge(raw) { return typeof raw === "string" && (native.test(raw) || !!parseWarpBayBadge(raw)); }
