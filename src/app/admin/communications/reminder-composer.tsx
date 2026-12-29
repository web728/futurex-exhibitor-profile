"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Send } from "lucide-react";
import { Badge, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/form-bits";
import { MODULE_KEYS, MODULE_LABELS, SCHEMES, SCHEME_LABELS, type ModuleKey } from "@/lib/constants";
import {
  filterReminderExhibitors, isReminderSendFilter, matchesReminderFilter, selectedReminderRecipients, REMINDER_FILTERS, REMINDER_STATUS_LABELS,
  type ReminderExhibitor, type ReminderFilter,
} from "@/lib/reminder-filters";

export function ReminderComposer({ exhibitors, children }: { exhibitors: ReminderExhibitor[]; children: ReactNode }) {
  const [module, setModule] = useState<ModuleKey>(MODULE_KEYS[0]);
  const [status, setStatus] = useState<ReminderFilter>("pending");
  const [search, setSearch] = useState("");
  const [hall, setHall] = useState("");
  const [scheme, setScheme] = useState("");
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [selected, setSelected] = useState<string[]>([]);
  const { pending } = useFormStatus();
  const halls = [...new Set(exhibitors.map((c) => c.hall).filter(Boolean))].sort();
  const matching = filterReminderExhibitors(exhibitors, module, status, search, hall, scheme);
  const canSend = isReminderSendFilter(status);
  const recipients = selectedReminderRecipients(matching, status, audience, selected);
  const recipientIds = new Set(recipients.map((c) => c.id));
  // Reset explicit selection whenever the filter changes. Hidden rows must never be sent.
  const resetSelection = () => setSelected([]);
  function toggle(id: string) {
    setAudience("selected");
    const previous = audience === "all" ? matching.map((c) => c.id) : selected;
    setSelected(previous.includes(id) ? previous.filter((i) => i !== id) : [...previous, id]);
  }

  return (
    <fieldset disabled={pending} className="min-w-0 space-y-5">
      <Field label="Form" htmlFor="r-mod" required>
        <Select id="r-mod" name="module" value={module} onChange={(e) => { setModule(e.target.value as ModuleKey); resetSelection(); }}>
          {MODULE_KEYS.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
        </Select>
      </Field>
      <Field label="Form Status" htmlFor="r-status">
        <Select id="r-status" name="statusFilter" value={status} onChange={(e) => { setStatus(e.target.value as ReminderFilter); resetSelection(); }}>
          {REMINDER_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </Select>
      </Field>
      <Field label="Search Exhibitors" htmlFor="r-search">
        <Input id="r-search" type="search" placeholder="Company, email or stall number" value={search} onChange={(e) => { setSearch(e.target.value); resetSelection(); }} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Hall" htmlFor="r-hall">
          <Select id="r-hall" value={hall} onChange={(e) => { setHall(e.target.value); resetSelection(); }}>
            <option value="">All Halls</option>
            {halls.map((h) => <option key={h} value={h}>{h}</option>)}
          </Select>
        </Field>
        <Field label="Stall Scheme" htmlFor="r-scheme">
          <Select id="r-scheme" value={scheme} onChange={(e) => { setScheme(e.target.value); resetSelection(); }}>
            <option value="">All Schemes</option>
            {SCHEMES.map((s) => <option key={s} value={s}>{SCHEME_LABELS[s]}</option>)}
          </Select>
        </Field>
      </div>

      <div className="space-y-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-ink" aria-live="polite">{matching.length} Matching Exhibitor{matching.length === 1 ? "" : "s"}</p>
          <Button type="button" variant="outline" onClick={() => { setSearch(""); setHall(""); setScheme(""); setStatus("pending"); resetSelection(); }}>Clear Filters</Button>
        </div>
        {canSend ? (
          <>
            <div className="grid gap-2">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-[3px] border border-line bg-white p-3 text-sm">
                <input type="radio" name="reminderMode" className="size-4 accent-ink" checked={audience === "all"} onChange={() => { setAudience("all"); resetSelection(); }} />
                All Matching Exhibitors
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-[3px] border border-line bg-white p-3 text-sm">
                <input type="radio" name="reminderMode" className="size-4 accent-ink" checked={audience === "selected"} onChange={() => { setAudience("selected"); resetSelection(); }} />
                Selected Exhibitors
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={!matching.length} onClick={() => { setAudience("selected"); setSelected(matching.map((c) => c.id)); }}>Select All</Button>
              <Button type="button" variant="outline" disabled={!recipients.length} onClick={() => { setAudience("selected"); resetSelection(); }}>Deselect All</Button>
            </div>
          </>
        ) : <p className="rounded-[3px] border border-line bg-mist/40 p-3 text-sm text-steel">View only. Reminders are available for pending, draft, not started and correction-required forms.</p>}
        <div className="max-h-80 overflow-y-auto rounded-[3px] border border-line" aria-label="Matching exhibitors">
          {matching.length ? matching.map((c) => (
            <label key={c.id} className="flex items-start gap-3 border-b border-line p-3 last:border-0 hover:bg-mist/40">
              {canSend && <input type="checkbox" className="mt-1 size-4 shrink-0 accent-ink" checked={recipientIds.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.name}`} />}
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-ink">{c.name}</span>
                <span className="block break-all text-xs text-steel">{c.emails.join(", ") || "No account email"}</span>
                <span className="block text-xs text-steel">{[c.hall, c.stall].filter(Boolean).join(" / ") || "Stall not added"}{c.scheme ? ` · ${SCHEME_LABELS[c.scheme]}` : ""}</span>
              </span>
              <Badge tone={matchesReminderFilter(c.statuses[module], "pending") ? "warn" : "neutral"} className="shrink-0 text-xs">{REMINDER_STATUS_LABELS[c.statuses[module]]}</Badge>
            </label>
          )) : <p className="p-5 text-center text-sm text-steel">No exhibitors match these filters.</p>}
        </div>
        <p className="text-sm font-semibold text-ink" aria-live="polite">{recipients.length} Selected for Reminder</p>
        <p className="text-xs leading-relaxed text-steel">Review the selected list before sending. The current form status is checked again on the server before reminders are queued.</p>
        {recipients.length > 2000 && <p role="alert" className="text-sm text-red-700">Select at most 2,000 exhibitors per reminder.</p>}
        {recipients.map((c) => <input key={c.id} type="hidden" name="companyIds" value={c.id} />)}
      </div>

      <Field label="Additional Note" htmlFor="r-note" hint="Optional message to include with the reminder.">
        <Textarea id="r-note" name="note" rows={3} className="min-h-28" maxLength={1000} placeholder="Add any relevant instructions..." />
      </Field>
      <div className="border-t border-line pt-5">{children}</div>
      <div className="border-t border-line pt-5">
        <SubmitButton disabled={!canSend || !recipients.length || recipients.length > 2000} className="min-h-11 w-full sm:w-auto">
          <Send className="size-4 shrink-0" aria-hidden="true" /> Send Reminders ({recipients.length})
        </SubmitButton>
      </div>
    </fieldset>
  );
}
