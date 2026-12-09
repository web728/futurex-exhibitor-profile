"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { isLiveSyncPath } from "@/lib/record-sync";

const CHANNEL = "futurex-portal-updates-v1";
const SYNC_INTERVAL_MS = 20_000;
const MIN_REFRESH_INTERVAL_MS = 1_500;

/** No record data or credentials are sent over the channel. Other tabs re-read their own authorized page. */
export function publishPortalChange() {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage("changed");
    channel.close();
  } catch { /* periodic refresh still works when a browser blocks BroadcastChannel */ }
}

/** Refresh the RSC tree, never the entire browser. Pause while editing/saving, hidden or offline. */
export function usePortalSync(pathname: string) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const lastRefresh = useRef(0);
  useEffect(() => {
    if (!isLiveSyncPath(pathname)) return;
    const refresh = () => {
      if (pending || document.visibilityState !== "visible" || !navigator.onLine) return;
      if (document.querySelector('[data-sync-dirty="true"], [data-sync-filter-dirty="true"], [aria-busy="true"], [role="dialog"][data-state="open"], dialog[open]')) return;
      const focused = document.activeElement;
      if (focused?.matches('input:not([type="hidden"]), textarea, select, [contenteditable="true"]')) return;
      if (Date.now() - lastRefresh.current < MIN_REFRESH_INTERVAL_MS) return;
      lastRefresh.current = Date.now();
      startTransition(() => router.refresh());
    };
    // GET filters are unsaved UI input too. Do not refresh a half-filled filter form.
    const markFilter = (event: Event) => {
      const field = event.target;
      if (!(field instanceof HTMLElement)) return;
      const form = field.closest("form");
      if (form?.method.toLowerCase() === "get" && !form.hasAttribute("data-sync-dirty")) form.dataset.syncFilterDirty = "true";
    };
    const clearFilter = (event: Event) => {
      if (event.target instanceof HTMLFormElement) delete event.target.dataset.syncFilterDirty;
    };
    document.addEventListener("input", markFilter);
    document.addEventListener("change", markFilter);
    document.addEventListener("submit", clearFilter);
    document.addEventListener("reset", clearFilter);
    const interval = window.setInterval(refresh, SYNC_INTERVAL_MS);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    let channel: BroadcastChannel | undefined;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(CHANNEL);
        channel.addEventListener("message", refresh);
      }
    } catch { /* use the interval/focus fallback */ }
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("input", markFilter);
      document.removeEventListener("change", markFilter);
      document.removeEventListener("submit", clearFilter);
      document.removeEventListener("reset", clearFilter);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      channel?.close();
    };
  }, [pathname, pending, router, startTransition]);
}
