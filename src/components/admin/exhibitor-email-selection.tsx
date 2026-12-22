"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FormMessage, type FormState } from "@/components/form-bits";
import { Button } from "@/components/ui";
import { BULK_EMAIL_ENDPOINT, bulkEmailMessage, parseBulkEmailInput, type BulkEmailInput, type BulkEmailReceipt } from "@/lib/bulk-email";

export function ExhibitorEmailSelection({ children, scope }: { children: ReactNode; scope: string }) {
  const [state, setState] = useState<FormState>(null);
  const [pending, setPending] = useState(false);
  const [previous, setPrevious] = useState<BulkEmailInput | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const previousRef = useRef<BulkEmailInput | null>(null);
  const storageKey = `futurex-bulk-email-pending-v1:${scope}`;

  function readPrevious(): BulkEmailInput | null {
    try { return parseBulkEmailInput(JSON.parse(sessionStorage.getItem(storageKey) ?? "null")); }
    catch { return null; }
  }

  useEffect(() => {
    // Restore only the receipt identity; never automatically submit or resend on reload.
    const timer = window.setTimeout(() => {
      if (busy.current) return;
      let restored: BulkEmailInput | null = null;
      try { restored = parseBulkEmailInput(JSON.parse(sessionStorage.getItem(storageKey) ?? "null")); } catch { /* optional browser storage */ }
      previousRef.current = restored;
      setPrevious(restored);
      if (restored) setState({ ok: false, error: "A previous bulk request has not been confirmed. Check/retry that same request before sending a new batch." });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  function remember(batch: BulkEmailInput | null) {
    previousRef.current = batch;
    setPrevious(batch);
    try {
      if (batch) sessionStorage.setItem(storageKey, JSON.stringify(batch));
      else sessionStorage.removeItem(storageKey);
    } catch { /* same-tab ref still prevents accidental duplicates */ }
  }

  function selectPage(checked: boolean) {
    form.current?.querySelectorAll<HTMLInputElement>('input[name="ids"][type="checkbox"]').forEach(input => { input.checked = checked; });
  }

  async function send(batch: BulkEmailInput) {
    if (busy.current) return;
    busy.current = true;
    remember(batch);
    setPending(true);
    setState(null);
    try {
      const response = await fetch(BULK_EMAIL_ENDPOINT, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(batch),
        signal: AbortSignal.timeout(90_000),
      });
      const data: BulkEmailReceipt | { error?: string } = await response.json();
      if (!response.ok) {
        const message = "error" in data ? data.error : undefined;
        setState({ ok: false, error: `${message || "Mail request not confirmed."} Check/retry the same request; do not start a duplicate batch.` });
        return;
      }
      if ("status" in data && data.status === "complete") {
        setState(bulkEmailMessage(data.result));
        remember(null);
        selectPage(false);
      } else if ("status" in data && data.status === "processing") {
        setState({ ok: true, message: "The original batch is still being queued. Check/retry the same request shortly. It will not run twice." });
      } else {
        setState({ ok: false, error: "The batch may have been interrupted after some emails were queued. Check Communications before starting another batch. This request will not be replayed." });
      }
    } catch {
      setState({ ok: false, error: "The server response was interrupted. Check/retry the same request after reconnecting; no automatic duplicate batch will be sent." });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form
      ref={form}
      action="/admin/reports"
      method="get"
      className="min-w-0"
      aria-busy={pending}
      onSubmit={(event) => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (submitter?.getAttribute("formaction") === "/admin/reports") {
          if (busy.current) event.preventDefault();
          return;
        }
        event.preventDefault();
      }}
    >
      <div className="space-y-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => selectPage(true)}>Select This Page</Button>
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => selectPage(false)}>Clear Selection</Button>
          <Button type="button" size="sm" variant="dark" disabled={pending || !!previous} onClick={() => {
            if (busy.current) return;
            const unresolved = previousRef.current ?? readPrevious();
            if (unresolved) { remember(unresolved); setState({ ok: false, error: "Check/retry the previous request first." }); return; }
            if (!form.current) return;
            const ids = new FormData(form.current).getAll("ids").map(String);
            if (!ids.length || ids.length > 100) { setState({ ok: false, error: "Select between 1 and 100 exhibitors." }); return; }
            if (!window.confirm(`Queue emails for ${ids.length} selected exhibitor(s)? Invited accounts receive a fresh link; active accounts receive a login reminder.`)) return;
            void send({ requestId: crypto.randomUUID(), ids });
          }}>{pending ? "Queuing Emails…" : "Resend Selected Emails"}</Button>
          {previous && <>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void send(previous)}>Check / Retry Same Request</Button>
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => {
              if (!window.confirm("Only clear this request after checking Communications for queued/sent emails. Clearing does not cancel any emails. Continue?")) return;
              remember(null);
              setState(null);
            }}>Clear Previous Request</Button>
          </>}
        </div>
        <p className="text-xs text-steel">Only checked exhibitors on this page receive emails. Invited accounts get a new invitation; active accounts get a login reminder. Cancelled or deactivated accounts are skipped.</p>
        <FormMessage state={state} />
      </div>
      {children}
    </form>
  );
}
