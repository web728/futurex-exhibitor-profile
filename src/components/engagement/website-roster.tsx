"use client";
import { useState } from "react";

type Row = { id: string; name: string; company: string; designation: string; email: string; phone: string; providerStatus: string; submittedAt: string };
async function request(body: object) {
  const response = await fetch("/api/engagement/staff", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Website registration request failed.");
  return data;
}
export function WebsiteRoster({ configured, autoMatch }: { configured: boolean; autoMatch: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [badge, setBadge] = useState("");
  const [check, setCheck] = useState("");
  async function load(next = false) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const data = await request({ action: "website-roster", ...(next && cursor ? { cursor } : {}) });
      setRows(data.rows); setCursor(data.nextCursor); setLoaded(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to load registrations."); }
    finally { setBusy(false); }
  }
  async function verify() {
    if (busy) return;
    setBusy(true); setError(""); setCheck("");
    try {
      const data = await request({ action: "website-badge-check", badge });
      setCheck(data.matched ? "Exact ID and profile match found in the website database. Confirm the identifier contract with visitor badge provider before enabling automatic linking." : "No unique confirmed match. Check the stored provider userId and the complete QR value. Do not enable automatic linking until the mapping is confirmed.");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to check mapping."); }
    finally { setBusy(false); }
  }
  return <section className="rounded-lg border bg-white p-4 space-y-4">
    <div><h2 className="text-lg font-bold">Registered visitors</h2>
      <p className="text-sm text-neutral-600">Visitors already registered on odishaminingexpo.com. Tap the button below to see their details. No need to add them again. Entrance and stall visits are recorded separately.</p></div>
    {!configured ? <p className="rounded border border-amber-200 bg-amber-50 p-3 text-sm">Website registration connection is not configured for this event. Set the server-only source URL, shared secret and event ID. The optional manual visitor list is available below.</p> :
      <><p className="text-sm font-medium">{autoMatch ? "Automatic booth identity linking enabled." : "Connected configuration; automatic identity linking is disabled until the QR identifier mapping is confirmed."}</p>
      <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void load()} className="rounded bg-amber-400 px-4 py-2 text-sm font-bold disabled:opacity-50">{busy ? "Loading…" : "Show registered visitors"}</button>{cursor && <button type="button" disabled={busy} onClick={() => void load(true)} className="rounded border px-4 py-2 text-sm">Older registrations</button>}</div>
      {loaded && <><p className="text-xs text-neutral-600">Showing {rows.length} source records on this page.</p><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Visitor", "Company", "Email / mobile", "Badge status", "Registered (IST)"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-t align-top"><td className="p-2">{row.name}<br/><span className="text-xs text-neutral-600">{row.designation}</span></td><td>{row.company}</td><td>{row.email}<br/>{row.phone}</td><td>{row.providerStatus || "Unknown"}</td><td>{row.submittedAt ? new Date(row.submittedAt).toLocaleString("en-IN", {timeZone: "Asia/Kolkata"}) : "—"}</td></tr>)}</tbody></table></div>{!rows.length && <p>No registrations on this page.</p>}</>}
      <details className="border-t pt-3 space-y-2"><summary className="cursor-pointer font-semibold text-sm">Advanced: check badge connection</summary><label htmlFor="website-badge-check" className="block font-semibold text-sm">Check a visitor badge</label><textarea id="website-badge-check" rows={2} maxLength={700} value={badge} onChange={e => {setBadge(e.target.value); setCheck("");}} className="w-full rounded border p-2 text-sm" placeholder="Paste the complete decoded QR (five tab-separated fields)."/><button type="button" disabled={busy || !badge.trim()} onClick={() => void verify()} className="rounded border px-3 py-2 text-sm font-semibold disabled:opacity-50">Check mapping (read-only)</button>{check && <p role="status" className="text-sm">{check}</p>}</details></>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}
