"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Badge, Button, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/form-bits";
import { matchesRecoveryFilter, recoveryStateLabel, type RecoveryFilter, type RecoveryRow } from "@/lib/file-recovery";

export function RecoveryComposer({ rows }: { rows: RecoveryRow[] }) {
  const [filter, setFilter] = useState<RecoveryFilter>("missing");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const { pending } = useFormStatus();
  const visible = rows.map(row => ({ ...row, issues: row.issues.filter(issue => matchesRecoveryFilter(issue, filter)) }))
    .filter(row => row.issues.length && `${row.companyName} ${row.accountEmail} ${row.stall}`.toLowerCase().includes(query.trim().toLowerCase()));
  const selectedIds = visible.filter(row => selected.includes(row.companyId)).map(row => row.companyId);
  return <fieldset disabled={pending} className="min-w-0 space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-semibold">File status
        <Select name="filter" value={filter} onChange={e => { setFilter(e.target.value as RecoveryFilter); setSelected([]); }}>
          <option value="missing">Submitted files missing</option>
          <option value="pending">Required files not submitted</option>
          <option value="all">All missing or not submitted</option>
        </Select>
      </label>
      <label className="space-y-1 text-sm font-semibold">Search exhibitors
        <Input type="search" value={query} onChange={e => { setQuery(e.target.value); setSelected([]); }} placeholder="Company, email or stall" />
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" disabled={!visible.length} onClick={() => setSelected(visible.map(r => r.companyId))}>Select All Matching</Button>
      <Button type="button" variant="outline" disabled={!selectedIds.length} onClick={() => setSelected([])}>Clear Selection</Button>
      <span className="text-sm text-steel">{visible.length} matching · {selectedIds.length} selected</span>
    </div>
    <div className="max-h-[36rem] overflow-y-auto rounded border border-line">
      {visible.length ? visible.map(row => <div key={row.companyId} className="border-b border-line p-4 last:border-b-0">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-ink" checked={selectedIds.includes(row.companyId)} onChange={() => setSelected(old => old.includes(row.companyId) ? old.filter(id => id !== row.companyId) : [...old, row.companyId])} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{row.companyName}</span>
            <span className="block break-all text-xs text-steel">{row.accountEmail} · {row.stall || "Stall not assigned"}</span>
          </span>
          <Badge tone="warn">{row.issues.length} file{row.issues.length === 1 ? "" : "s"}</Badge>
        </label>
        <ul className="ml-7 mt-3 space-y-1 text-sm">
          {row.issues.map((issue, i) => <li key={`${issue.assetId}-${i}`} className="break-words"><span className="font-medium">{issue.label}</span>{issue.filename ? ` — ${issue.filename}` : ""} <span className="text-steel">· {recoveryStateLabel[issue.state]}</span></li>)}
        </ul>
      </div>) : <p className="p-5 text-center text-sm text-steel">No exhibitors match this filter.</p>}
    </div>
    {selectedIds.map(id => <input key={id} type="hidden" name="companyId" value={id} />)}
    <p className="text-sm text-steel">Only selected exhibitors with a confirmed issue will receive email and a portal notification. You can send again if files are still missing. Emails already waiting for delivery will not be duplicated. If needed, only affected forms reopen for 48 hours.</p>
    <SubmitButton disabled={!selectedIds.length} pendingText="Checking files and queuing emails…">Send Re-upload Request ({selectedIds.length})</SubmitButton>
  </fieldset>;
}
