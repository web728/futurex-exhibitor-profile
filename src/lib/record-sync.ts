/** Shared, deterministic rules for adopting a server response without overwriting local edits. */
export type SnapshotDecision = "ignore" | "adopt" | "conflict" | "defer";

export function snapshotDecision(input: {
  currentVersion: number;
  incomingVersion: number;
  changed: boolean;
  dirty: boolean;
  busy: boolean;
}): SnapshotDecision {
  if (!input.changed || input.incomingVersion < input.currentVersion) return "ignore";
  if (input.busy) return "defer";
  if (input.dirty) return input.incomingVersion > input.currentVersion ? "conflict" : "defer";
  return "adopt";
}

export const RECORD_CONFLICT_MESSAGE = "A newer version is saved on the server. Your current entries are still here. Copy any unsaved changes, then choose Load latest version. Your local unsaved entries have not been replaced.";
export const REQUEST_UNCERTAIN_MESSAGE = "We could not confirm the result of this request. Check your internet connection and try again. If the problem continues, copy your entries and load the latest version. Your current entries have been kept.";

/** Only known status and version-aware pages are eligible for periodic refresh. */
export function isLiveSyncPath(path: string): boolean {
  const clean = path.replace(/\/$/, "") || "/";
  const moduleKey = "(?:catalogue|fascia|furniture|power|design|machinery|badges|possession)";
  return ["/portal", "/portal/downloads", "/portal/visitor-leads", "/admin/visitor-engagement", "/portal/profile", "/portal/stall", "/portal/notifications", "/admin", "/admin/approvals", "/admin/passes"].includes(clean)
    || /^\/(?:admin\/visitor-engagement|portal\/visitor-leads)\/(?:registrations|attendance|leads|history|meetings)$/.test(clean)
    || new RegExp(`^/portal/${moduleKey}$`).test(clean)
    || /^\/portal\/passes\/(?:entry|removal|exit|[a-f0-9]{24})$/.test(clean)
    || new RegExp(`^/admin/exhibitors/[a-f0-9]{24}/${moduleKey}$`).test(clean);
}

/** Keep technical error details out of the UI while giving a useful next step. */
export function requestFailureMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message : "";
  if (/server action|unexpected response|\b404\b/i.test(detail)) {
    return "The page could not reach its save endpoint. This may happen after a deployment. Copy any unsaved entries, reopen the form, then check its saved status before trying again.";
  }
  return REQUEST_UNCERTAIN_MESSAGE;
}
