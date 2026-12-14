"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { publishPortalChange } from "@/components/shell/portal-sync";
export function StaffAction({ action, id, status, label, confirmText }: { action: string; id: string; status: string; label: string; confirmText?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function apply() {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/engagement/staff", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, id, status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Update failed.");
      setSuccess(action === "external-access" ? "Access email queued." : "Saved."); publishPortalChange(); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save. Retry."); }
    finally { setBusy(false); }
  }
  return <span className="inline-block mr-2" aria-busy={busy}><button type="button" disabled={busy} onClick={apply} className="rounded border border-neutral-300 px-3 py-1 text-sm font-semibold hover:bg-amber-100 disabled:opacity-50">{busy ? "Saving…" : label}</button>{success && <span role="status" className="block text-green-700 text-xs">{success}</span>}{error && <span role="alert" className="block text-red-700 text-xs">{error}</span>}</span>;
}
