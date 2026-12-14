"use client";
import { useEffect, useRef, useState } from "react";
type Message = { id: string; targetId: string; targetName: string; sender: "visitor" | "exhibitor"; body: string; at: string };
export function MessageInbox({ role, access, targets = [], initialTarget = "" }: { role: "visitor" | "exhibitor"; access?: string; targets?: { id: string; name: string }[]; initialTarget?: string }) {
  const [messages, setMessages] = useState<Message[]>([]); const [target, setTarget] = useState(initialTarget); const [body, setBody] = useState(""); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState("");
  const retry = useRef<{ target: string; body: string; id: string } | null>(null);
  const url = `/api/engagement/${role === "visitor" ? "visitor" : "staff"}`;
  useEffect(() => {
    let active = true; let loading = false;
    async function load() {
      if (loading || !navigator.onLine || document.hidden) return; loading = true;
      try {
        const res = await fetch(url, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "messages", access }), signal: AbortSignal.timeout(12000) });
        const data = await res.json(); if (!active) return;
        if (!res.ok) { setNotice(data.error || "Could not load messages."); if ([401,403].includes(res.status)) setMessages([]); return; }
        setMessages(data.messages);
      } catch { if (active) setNotice("Connection unavailable. Existing messages remain visible; reconnect to send or refresh."); } finally { loading = false; }
    }
    void load(); const timer = window.setInterval(load, 20000); window.addEventListener("online", load); document.addEventListener("visibilitychange", load);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("online", load); document.removeEventListener("visibilitychange", load); };
  }, [access, url]);
  const contacts = new Map([...targets.map((t) => [t.id, t.name] as const), ...messages.map((m) => [m.targetId, m.targetName] as const)]);
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy || !target || !body.trim()) return; setBusy(true); setNotice("");
    try {
      if (!retry.current || retry.current.target !== target || retry.current.body !== body.trim()) retry.current = { target, body: body.trim(), id: crypto.randomUUID() };
      const response = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "send-message", access, targetId: target, body: retry.current.body, requestId: retry.current.id }), signal: AbortSignal.timeout(15000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Message could not be saved.");
      retry.current = null; setBody(""); setNotice("Message sent.");
      try { const refresh = await fetch(url, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "messages", access }), signal: AbortSignal.timeout(12000) });
      if (refresh.ok) setMessages((await refresh.json()).messages); else setNotice("Message saved. Inbox refresh pending."); } catch { setNotice("Message saved. Inbox refresh pending."); }
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not confirm message delivery. Your draft is kept."); } finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-lg border bg-white p-4"><h2 className="font-bold">Private business messages</h2><p className="text-sm text-neutral-600">{role === "exhibitor" ? "Reply to registered visitors who started a conversation with your company." : "Message a published exhibitor before your visit. Only the two participants can read the inbox."} Latest 200 messages; refreshes while online.</p><label className="block text-sm font-semibold">Conversation<select value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy} className="mt-1 block w-full rounded border p-2"><option value="">Choose {role === "visitor" ? "exhibitor" : "visitor"}</option>{[...contacts].map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label><div className="max-h-96 space-y-2 overflow-auto rounded border bg-neutral-50 p-3">{messages.filter((m) => m.targetId === target).map((m) => <div key={m.id} className={`rounded p-3 text-sm ${m.sender === role ? "ml-8 bg-amber-100" : "mr-8 bg-white border"}`}><p className="text-xs font-semibold">{m.sender === role ? "You" : m.targetName} · {new Date(m.at).toLocaleString("en-IN", {timeZone:"Asia/Kolkata"})}</p><p className="whitespace-pre-wrap break-words">{m.body}</p></div>)}{!messages.some((m) => m.targetId === target) && <p className="text-sm text-neutral-600">No messages in this conversation.</p>}</div><form onSubmit={send} data-sync-dirty={body ? "true" : "false"} aria-busy={busy} className="space-y-2"><label className="block text-sm">Message<textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={3} required disabled={busy} className="block w-full rounded border p-2"/></label><button className="rounded bg-amber-400 px-4 py-2 font-bold disabled:opacity-50" disabled={busy || !target || !body.trim()}>{busy ? "Sending…" : "Send message"}</button></form>{notice && <p role="status" className="text-sm">{notice}</p>}</section>;
}
