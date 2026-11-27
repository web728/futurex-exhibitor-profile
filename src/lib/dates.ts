/** All dates are stored in UTC and displayed in IST (Asia/Kolkata, UTC+05:30, no DST). */
export const IST_TZ = "Asia/Kolkata";

const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TZ,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, day: "2-digit", month: "short", year: "numeric" });

export function formatIST(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return `${dateTimeFmt.format(date)} IST`;
}

export function formatISTDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "—";
  return dateFmt.format(date);
}

/** Parse an HTML datetime-local value ("YYYY-MM-DDTHH:mm") entered in IST into a UTC Date. */
export function parseISTLocal(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3] ?? ":00"}+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Format a Date as an IST datetime-local input value. */
export function toISTLocalInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 16);
}

/** Parse a YYYY-MM-DD date as midnight IST. */
export function parseISTDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
  const d = new Date(`${value.trim()}T00:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toISTDateInput(d: Date | string | null | undefined): string {
  return toISTLocalInput(d).slice(0, 10);
}

/** "20:00" → "8:00 PM". */
export function formatClock(hhmm: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? "");
  if (!m) return "—";
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

const dayFmt = new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, hour: "numeric", minute: "2-digit", hour12: true });

/** "Thu, 7 Jan 2027". */
export function formatISTDay(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? "—" : dayFmt.format(date);
}

/** "11:00 AM". */
export function formatISTTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? "—" : timeFmt.format(date).toUpperCase();
}

/** Inclusive date range such as "7–10 January 2027". */
export function formatDateRange(start: Date, end: Date): string {
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: IST_TZ, ...o }).format(d);
  const sameMonth = f(start, { month: "long", year: "numeric" }) === f(end, { month: "long", year: "numeric" });
  return sameMonth ? `${f(start, { day: "numeric" })}–${f(end, { day: "numeric", month: "long", year: "numeric" })}` : `${f(start, { day: "numeric", month: "long" })} – ${f(end, { day: "numeric", month: "long", year: "numeric" })}`;
}
