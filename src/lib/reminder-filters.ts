import type { ModuleKey, Scheme, SubmissionStatus } from "@/lib/constants";

export type ReminderStatus = SubmissionStatus | "pending_review" | "not_applicable" | "needs_stall";
export const REMINDER_SEND_FILTERS = ["pending", "not_started", "draft", "changes_requested"] as const;
export type ReminderSendFilter = (typeof REMINDER_SEND_FILTERS)[number];
export type ReminderFilter = ReminderStatus | "pending" | "all";

export const REMINDER_FILTERS: { value: ReminderFilter; label: string }[] = [
  { value: "pending", label: "All Pending (Not Started, Draft, Changes Requested)" },
  { value: "not_started", label: "Not Started" },
  { value: "draft", label: "Partially Filled / Draft" },
  { value: "changes_requested", label: "Correction Required" },
  { value: "submitted", label: "Submitted" },
  { value: "pending_review", label: "Awaiting Approval" },
  { value: "approved", label: "Approved" },
  { value: "not_required", label: "Not Required" },
  { value: "rejected", label: "Rejected" },
  { value: "not_applicable", label: "Not Applicable" },
  { value: "needs_stall", label: "Stall Details Required" },
  { value: "all", label: "All Statuses (View Only)" },
];

export const REMINDER_STATUS_LABELS: Record<ReminderStatus, string> = {
  not_started: "Not Started", draft: "Draft", changes_requested: "Correction Required",
  submitted: "Submitted", pending_review: "Awaiting Approval", approved: "Approved",
  not_required: "Not Required", rejected: "Rejected", not_applicable: "Not Applicable",
  needs_stall: "Stall Details Required",
};

export interface ReminderExhibitor {
  id: string;
  name: string;
  emails: string[];
  hall: string;
  stall: string;
  scheme: Scheme | "";
  statuses: Record<ModuleKey, ReminderStatus>;
}

export function isReminderSendFilter(value: string): value is ReminderSendFilter {
  return (REMINDER_SEND_FILTERS as readonly string[]).includes(value);
}

export function matchesReminderFilter(status: ReminderStatus, filter: ReminderFilter): boolean {
  if (filter === "all") return true;
  if (filter === "pending") return status === "not_started" || status === "draft" || status === "changes_requested";
  return status === filter;
}

export function filterReminderExhibitors(exhibitors: ReminderExhibitor[], module: ModuleKey, status: ReminderFilter, search: string, hall: string, scheme: string): ReminderExhibitor[] {
  const query = search.trim().toLowerCase();
  return exhibitors.filter((c) =>
    matchesReminderFilter(c.statuses[module], status)
    && (!hall || c.hall === hall)
    && (!scheme || c.scheme === scheme)
    && (!query || [c.name, c.stall, ...c.emails].some((value) => value.toLowerCase().includes(query))),
  );
}

export function selectedReminderRecipients(matching: ReminderExhibitor[], status: ReminderFilter, audience: "all" | "selected", selected: string[]): ReminderExhibitor[] {
  if (!isReminderSendFilter(status)) return [];
  const ids = new Set(selected);
  return matching.filter((c) => audience === "all" || ids.has(c.id));
}
