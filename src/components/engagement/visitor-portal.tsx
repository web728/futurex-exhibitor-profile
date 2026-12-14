"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { MessageInbox } from "./message-inbox";
import type { FormEvent } from "react";
type VisitorTab = "directory" | "account" | "meetings" | "matches" | "messages";
type Entry = { id: string; name: string; hall: string; stall: string; description: string; match: number; similarity?: number };
type Meeting = { companyId: string; day: string; time: string; status: string; message: string };
type Dashboard = { name: string; interests: string; status: string; aiAvailable: boolean; externalBadge: boolean; badge: string | null; qr: string | null; directory: Entry[]; meetings: Meeting[]; start: string; end: string; open: string; close: string; eventName: string; venue: string };
const btn = "rounded-md bg-amber-400 px-4 py-2.5 font-bold text-neutral-900 disabled:opacity-50";
const field = "w-full rounded-md border border-neutral-300 bg-white p-2.5 text-sm";
const CACHE_KEY = "futurex-public-directory-omi27-v1";
class VisitorRequestError extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function api<T>(payload: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/engagement/visitor", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(25000) });
  const data = await response.json();
  if (!response.ok) throw new VisitorRequestError(data.error || "Request failed. Check your connection and try again.", response.status);
  return data as T;
}
function errText(err: unknown) { return err instanceof Error ? err.message : "Request failed. Please retry."; }
function MeetingRequest({ entry, dashboard, access, onSaved, initiallyOpen = false }: { entry: Entry; dashboard: Dashboard; access: string; onSaved: () => void; initiallyOpen?: boolean }) {
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return; setBusy(true); setNotice(""); const data = new FormData(e.currentTarget);
    try { await api({ action: "meeting", access, companyId: entry.id, day: data.get("day"), time: data.get("time"), message: data.get("message") }); setNotice("Meeting request saved. Awaiting exhibitor confirmation."); onSaved(); }
    catch (error) { setNotice(errText(error)); } finally { setBusy(false); }
  }
  return <details open={initiallyOpen || undefined} className="mt-3 rounded border border-amber-300 p-3"><summary className="cursor-pointer rounded bg-amber-400 px-3 py-2 font-bold">Book Meeting</summary><form onSubmit={send} className="mt-3 space-y-2"><label className="block text-sm">Day<input name="day" type="date" required min={dashboard.start} max={dashboard.end} defaultValue={dashboard.start} className={field}/></label><label className="block text-sm">Preferred time (IST)<input name="time" type="time" required min={dashboard.open} max={dashboard.close} defaultValue={dashboard.open} className={field}/></label><label className="block text-sm">What would you like to discuss?<textarea name="message" required maxLength={500} rows={2} className={field}/></label><button disabled={busy} className={btn}>{busy ? "Sending…" : "Send meeting request"}</button>{notice && <p role="status" className="text-sm">{notice}</p>}</form></details>;
}
export function VisitorPortal({ allowRegistration, initialTab = "directory", aiConfigured = false }: { allowRegistration: boolean; initialTab?: VisitorTab; aiConfigured?: boolean }) {
  const [directory, setDirectory] = useState<Entry[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [access, setAccess] = useState(""); const [code, setCode] = useState("");
  const [email, setEmail] = useState(""); const [otp, setOtp] = useState(""); const [otpSent, setOtpSent] = useState(false);
  const [query, setQuery] = useState(""); const [interests, setInterests] = useState("");
  const [tab, setTab] = useState<VisitorTab>(initialTab);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const [cached, setCached] = useState(false);
  const [returnTab, setReturnTab] = useState<VisitorTab>("account");
  const [bookingTarget, setBookingTarget] = useState("");
  const [messageTarget, setMessageTarget] = useState("");
  const [savedIds, setSavedIds] = useState<string[]>([]); const [onlySaved, setOnlySaved] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await api<{ directory: Entry[] }>({ action: "directory" });
        if (active) { setDirectory(result.directory); setCached(false); }
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ entries: result.directory, at: Date.now() })); } catch { /* storage is optional */ }
      } catch {
        if (!active) return;
        try { const old = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); if (old && Array.isArray(old.entries) && Date.now() - old.at < 7 * 86400000) { setDirectory(old.entries); setCached(true); setMessage("Showing previously saved public exhibitor information. Reconnect for current allocations."); return; } } catch { /* no usable public cache */ }
        setMessage("Could not load the exhibitor directory. Reconnect and reload this page.");
      }
    }
    void load(); return () => { active = false; };
  }, []);
  const currentStatus = dashboard?.status;
  useEffect(() => {
    if (!access) return;
    let active = true; let running = false;
    const poll = async () => {
      if (running || document.hidden || !navigator.onLine) return; running = true;
      try {
        const data = await api<{ status: string; meetings: Meeting[] }>({ action: "status", access });
        if (!active) return;
        if (data.status !== currentStatus) { const latest = await api<Dashboard>({ action: "dashboard", access }); if (active) setDashboard(latest); }
        else setDashboard((old) => old ? { ...old, status: data.status, meetings: data.meetings } : null);
      } catch (error) { if (active && error instanceof VisitorRequestError && [401,403].includes(error.status)) { setAccess(""); setDashboard(null); setCode(""); setInterests(""); setMessage("Sign-in expired. Sign in again."); setTab("account"); } } finally { running = false; }
    };
    const timer = window.setInterval(poll, 20000); window.addEventListener("online", poll);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("online", poll); };
  }, [access, currentStatus]);
  async function openAccount(value: string) {
    const result = await api<Dashboard>({ action: "dashboard", access: value });
    setDashboard(result); setAccess(value); setDirectory(result.directory); setInterests(old => old.trim() || result.interests); setCode(""); setCached(false); setTab(returnTab);
  }
  async function sendOtp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage("");
    try { await api({ action: "send-otp", email: email.trim() }); setOtpSent(true); setOtp(""); setMessage("If your visitor account is ready, a six-digit code has been sent. Check your inbox and spam folder."); }
    catch (error) { setMessage(errText(error)); } finally { setBusy(false); }
  }
  async function verifyOtp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage("");
    try { const result = await api<{ access: string }>({ action: "verify-otp", email: email.trim(), code: otp.trim() }); await openAccount(result.access); setOtp(""); setOtpSent(false); setMessage("You are signed in."); }
    catch (error) { setMessage(errText(error)); } finally { setBusy(false); }
  }
  async function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage("");
    try { await openAccount(code.trim()); setMessage("Private visitor account opened."); } catch (error) { setMessage(errText(error)); } finally { setBusy(false); }
  }
  async function register(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return; setBusy(true); setMessage(""); const fields = new FormData(e.currentTarget);
    try { const result = await api<{ access: string }>({ action: "register", name: fields.get("name"), email: fields.get("email"), phone: fields.get("phone"), company: fields.get("company"), designation: fields.get("designation"), interests: fields.get("interests"), consent: fields.get("consent") === "on", shareContact: fields.get("share") === "on" });
      // Give the visitor a private credential; never put it in the QR or localStorage.
      const url = URL.createObjectURL(new Blob([`Futurex private visitor access code\n${result.access}\nKeep this code private.\n`], { type: "text/plain" }));
      const link = document.createElement("a"); link.href = url; link.download = "Futurex-visitor-private-access.txt"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
      setCode(result.access); await openAccount(result.access); setMessage("Registration saved. Keep the downloaded private access code safe.");
    } catch (error) { setMessage(errText(error)); } finally { setBusy(false); }
  }
  async function refresh() {
    if (!access || busy) return; setBusy(true); setMessage("");
    try { const result = await api<Dashboard>({ action: "dashboard", access }); setDashboard(result); setDirectory(result.directory); setInterests(result.interests); setMessage("Latest visitor account loaded."); } catch (error) { setMessage(errText(error)); } finally { setBusy(false); }
  }
  function signInFor(next: VisitorTab, companyId = "") { setReturnTab(next); setBookingTarget(companyId); setTab("account"); setMessage("Sign in with your registered email to continue."); }
  async function meetingSaved() {
    try { const latest = await api<{ status: string; meetings: Meeting[] }>({ action: "status", access }); setDashboard(old => old ? { ...old, ...latest } : null); setMessage("Meeting request sent. See My Meetings for the response."); } catch { setMessage("Meeting saved. Open My Meetings or refresh your account to see the latest status."); }
  }
  async function match(semantic: boolean) {
    if (busy) return;
    if (semantic && (!access || dashboard?.status !== "approved")) { signInFor("matches"); return; }
    setBusy(true); setMessage(""); setQuery(""); setOnlySaved(false);
    try {
      if (access && dashboard?.status === "approved") {
        const standard = await api<{ directory: Entry[] }>({ action: "interests", access, interests }); setDirectory(standard.directory);
        if (semantic) {
          try { const result = await api<{ directory: Entry[]; mode: string }>({ action: "semantic", access, consent: true }); setDirectory(result.directory); setMessage(result.mode === "semantic" ? "AI matches ready. Choose a company and tap Book Meeting." : "Standard matches ready. Choose a company and tap Book Meeting."); }
          catch (error) { setMessage(`AI could not complete this search. Standard matches are shown. ${errText(error)}`); }
          setCached(false); return;
        }
      } else { const result = await api<{ directory: Entry[] }>({ action: "directory", interest: interests }); setDirectory(result.directory); }
      setMessage("Matches ready. Choose a company and tap Book Meeting."); setCached(false);
    } catch (error) { setMessage(errText(error)); } finally { setBusy(false); }
  }
  function closeAccount() { setAccess(""); setDashboard(null); setCode(""); setInterests(""); setReturnTab("account"); setBookingTarget(""); setOtp(""); setOtpSent(false); setMessage("Private account closed. Your existing exhibition badge is unaffected."); setTab("directory"); }
  const visible = directory.filter((entry) => (!onlySaved || savedIds.includes(entry.id)) && `${entry.name} ${entry.description} ${entry.hall} ${entry.stall}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="min-h-screen bg-neutral-100 text-neutral-900">
    <header className="border-b-4 border-amber-400 bg-neutral-900 text-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Futurex Event Connect</p><h1 className="text-xl font-bold md:text-2xl">Odisha Mining & Infrastructure Expo 2027</h1><p className="text-xs text-neutral-200">7–10 January 2027 · Baramunda Exhibition Ground, Bhubaneswar</p></div><Link href="/login" className="rounded border border-neutral-500 px-3 py-2 text-sm font-semibold">Organizer / Exhibitor login</Link></div></header>
    <main className="mx-auto max-w-6xl space-y-4 px-3 py-5 md:px-6">
      <section className="rounded-lg border bg-white p-4"><h2 className="text-lg font-bold">Plan your exhibition visit</h2><p className="mt-1 text-sm text-neutral-600">Find exhibitors, match your business needs and book meetings. Already registered? Sign in with your registered email. No new registration needed.</p><button type="button" className={`${btn} mt-3`} onClick={() => { setTab("matches"); setMessage(""); }}>{aiConfigured ? "Find Business Partners with AI" : "Find Business Partners"}</button></section>
      <nav aria-label="Visitor navigation" className="grid grid-cols-2 gap-2 md:grid-cols-5">{([{ id:"directory", label:"Find Exhibitors" },{ id:"matches", label:"AI Business Match" },{ id:"meetings", label:"My Meetings" },{ id:"account", label:"Sign in / My Account" },{ id:"messages", label:"Messages" }] as const).map((item) => <button key={item.id} type="button" aria-current={tab === item.id ? "page" : undefined} onClick={() => { setTab(item.id); setMessage(""); if (item.id === "account") { setReturnTab("account"); setBookingTarget(""); } }} className={`rounded-md border px-3 py-3 text-sm font-bold ${tab === item.id ? "border-amber-400 bg-amber-400" : "bg-white"}`}>{item.label}</button>)}</nav>
      {message && <p role="status" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm">{message}</p>}
      {tab === "account" && <section className="space-y-4 rounded-lg border bg-white p-4"><h2 className="text-lg font-bold">{dashboard ? `Welcome, ${dashboard.name}` : "Sign in to your visitor account"}</h2>{dashboard ? <><p>Identity status: <strong>{dashboard.status}</strong></p>{dashboard.externalBadge ? <p>Use your existing exhibition visitor badge.</p> : dashboard.qr ? <div><Image src={dashboard.qr} alt="Your Futurex visitor QR badge" width={260} height={260} unoptimized/><a href={dashboard.qr} download="Futurex-Visitor-QR.png" className="inline-block rounded border px-3 py-2 font-semibold">Download QR</a></div> : <p>Awaiting organizer approval.</p>}<div className="flex gap-2"><button type="button" className={btn} disabled={busy} onClick={refresh}>Refresh account</button><button type="button" className="rounded border px-3 py-2" onClick={closeAccount}>Close private account</button></div></> : <><p className="text-sm">Sign in using the email you registered with. If your badge has not been linked yet, visit the event help desk.</p>
        {!otpSent ? <form onSubmit={sendOtp} className="max-w-lg space-y-3"><label className="block text-sm font-semibold">Registered email<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} className={field}/></label><button disabled={busy} className={btn}>{busy ? "Sending…" : "Send code"}</button></form> : <form onSubmit={verifyOtp} className="max-w-lg space-y-3"><p className="break-all text-sm">{email}</p><label className="block text-sm font-semibold">Six-digit email code<input inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/[^0-9]/g, ""))} className={field}/></label><button disabled={busy} className={btn}>{busy ? "Checking…" : "Sign in"}</button><button type="button" disabled={busy} onClick={() => { setOtpSent(false); setOtp(""); }} className="ml-2 rounded border px-3 py-2">Change email / resend</button></form>}
        <details className="border-t pt-3"><summary className="cursor-pointer text-sm font-semibold">Have an access code from the help desk?</summary><form onSubmit={signIn} className="mt-3 max-w-lg space-y-3"><label className="block text-sm font-semibold">Email access code<input type="password" autoComplete="off" required maxLength={43} value={code} onChange={(e) => setCode(e.target.value)} className={field}/></label><button disabled={busy} className={btn}>{busy ? "Opening…" : "Open account"}</button></form></details>
        {allowRegistration && <details className="rounded border p-4"><summary className="cursor-pointer font-bold">New visitor registration — only if not registered</summary><form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={register}>{[{name:"name",label:"Full name",required:true,max:120},{name:"email",label:"Email",required:true,max:254},{name:"company",label:"Company",required:true,max:160},{name:"designation",label:"Designation",required:false,max:100},{name:"phone",label:"Phone",required:false,max:30},{name:"interests",label:"Business interests",required:false,max:500}].map((f) => <label key={f.name} className="text-sm font-semibold">{f.label}<input name={f.name} type={f.name === "email" ? "email" : "text"} maxLength={f.max} required={f.required} className={field}/></label>)}<label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" name="consent" required/> I consent to event registration and recorded badge interactions.</label><label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" name="share"/> Share contact details with exhibitors I meet (optional).</label><button disabled={busy} className={btn}>Register new visitor</button></form></details>}</>}</section>}
      {tab === "messages" && (dashboard?.status === "approved" ? <MessageInbox key={messageTarget} role="visitor" access={access} targets={directory.map((d) => ({ id: d.id, name: d.name }))} initialTarget={messageTarget}/> : <section className="rounded border bg-white p-4">Open your verified account to send private business messages. <button type="button" className="font-bold underline" onClick={() => setTab("account")}>Open account</button></section>)}
      {tab === "meetings" && <section className="space-y-3 rounded-lg border bg-white p-4"><h2 className="text-lg font-bold">My meetings</h2>{!dashboard ? <p>Open your private account to request and manage meetings. <button type="button" className="font-bold underline" onClick={() => signInFor("meetings")}>Sign in</button></p> : !dashboard.meetings.length ? <p>No meeting requests yet. <button type="button" className="font-bold underline" onClick={() => setTab("matches")}>Find a business partner and book a meeting.</button></p> : dashboard.meetings.map((m,i) => <article key={`${m.companyId}:${m.day}:${m.time}:${i}`} className="rounded border p-3"><p className="font-semibold">{directory.find((d) => d.id === m.companyId)?.name || "Exhibitor"}</p><p>{m.day} · {m.time} IST · {m.status}</p><p className="whitespace-pre-wrap text-sm">{m.message}</p></article>)}</section>}
      {(tab === "directory" || tab === "matches") && <><section className="rounded-lg border bg-white p-4 space-y-3"><h2 className="text-lg font-bold">{tab === "matches" ? "Find relevant exhibitors" : "Browse published exhibitors"}</h2>{tab === "matches" && <><label className="block text-sm font-semibold">What products or business opportunities are you looking for?<textarea value={interests} onChange={(e) => setInterests(e.target.value)} rows={2} maxLength={500} className={field}/></label><button type="button" className={btn} disabled={busy || !interests.trim()} onClick={() => match(false)}>Find matching exhibitors</button>{aiConfigured && <div className="space-y-2 rounded border border-amber-200 bg-amber-50 p-3"><p className="font-bold">AI Business Match</p><p className="text-sm">Describe the products or services you need. By choosing Find with AI, you agree to send your business-interest text and published company descriptions to the AI service for matching. Do not enter personal or confidential information.</p><button type="button" disabled={busy || (dashboard?.status === "approved" && !interests.trim())} className={btn} onClick={() => match(true)}>{dashboard?.status === "approved" ? "Find with AI" : "Sign in to find with AI"}</button>{dashboard && dashboard.status !== "approved" && <p className="text-sm">Your visitor profile must be verified before AI matching and meetings.</p>}</div>}{!aiConfigured && <p className="text-sm text-neutral-600">AI is not configured. Standard exhibitor matching is available.</p>}</>}<label className="block text-sm font-semibold">Search company, product, hall or stall<input value={query} onChange={(e) => setQuery(e.target.value)} className={field} placeholder="Search exhibitors…"/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={onlySaved} onChange={(e) => setOnlySaved(e.target.checked)}/> Show my saved exhibitors (this session)</label><p className="text-xs text-neutral-600">{visible.length} published exhibitors{cached ? " · previously saved public data" : ""}. Hall and stall appear only for confirmed allocations.</p></section><div className="grid gap-3 lg:grid-cols-2">{visible.map((entry) => <article key={entry.id} className="rounded-lg border bg-white p-4"><div className="flex items-start justify-between gap-2"><div><h3 className="font-bold">{entry.name}</h3><p className="mt-1 text-sm font-semibold text-neutral-600">{entry.stall ? `${entry.hall} · ${entry.stall}` : "Stall allocation pending"}</p></div><button type="button" className="rounded border px-2 py-1 text-xs" aria-pressed={savedIds.includes(entry.id)} onClick={() => setSavedIds((old) => old.includes(entry.id) ? old.filter((id) => id !== entry.id) : [...old, entry.id])}>{savedIds.includes(entry.id) ? "Saved" : "Save"}</button></div>{entry.description && <p className="mt-3 whitespace-pre-wrap text-sm">{entry.description}</p>}{typeof entry.similarity === "number" ? <p className="mt-2 text-xs">Semantic similarity: {entry.similarity.toFixed(2)} (not a purchase probability)</p> : entry.match > 0 ? <p className="mt-2 text-xs">{entry.match} matching business-interest terms</p> : null}{dashboard?.status === "approved" ? <><button type="button" className="mt-3 rounded border px-3 py-2 text-sm font-semibold" onClick={() => {setMessageTarget(entry.id);setTab("messages");}}>Send message</button><MeetingRequest entry={entry} dashboard={dashboard} access={access} initiallyOpen={bookingTarget === entry.id} onSaved={() => { setBookingTarget(""); void meetingSaved(); }}/></> : <button type="button" className={`${btn} mt-3`} onClick={() => signInFor(tab, entry.id)}>Book Meeting — Sign in</button>}</article>)}</div>{!visible.length && <p className="rounded border bg-white p-4 text-sm">No published exhibitors match your search.</p>}</>}
    </main>
  </div>;
}
