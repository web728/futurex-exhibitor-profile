"use client";
import { useState } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import { previewBadgeWorkbookAction } from "@/app/actions/badge-import";
import { mergeBadgePersons, type BadgeImportGroup, type BadgePerson } from "@/lib/badge-import";

export function BadgeImport({ companyName, cap, getCurrent, onAppend, disabled }: { companyName: string; cap: number; getCurrent: () => BadgePerson[]; onAppend: (persons: BadgePerson[]) => void; disabled?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [groups, setGroups] = useState<BadgeImportGroup[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const group = groups.find(g => g.company === selected);
  async function preview() {
    if (!file || busy) return;
    setBusy(true); setMessage(""); setSelected(""); setGroups([]);
    try {
      const fd = new FormData(); fd.set("file", file);
      const res = await previewBadgeWorkbookAction(fd);
      if (res.ok) setGroups(res.data);
      else setMessage(res.error);
    } catch { setMessage("Could not read the file. Refresh and try again."); }
    finally { setBusy(false); }
  }
  function appendGroup() {
    if (!group) return;
    const old = getCurrent();
    const merged = mergeBadgePersons(old, group.persons);
    if (merged.length > cap) { setMessage(`Total would be ${merged.length}, but entitlement is ${cap}. Save a higher badge entitlement first.`); return; }
    onAppend(merged);
    setMessage("Names added to this form. Review them and choose Save as Admin Edit to submit.");
    setGroups([]); setSelected("");
  }
  return <div className="space-y-3 rounded border border-line bg-mist/30 p-3">
    <h3 className="font-semibold">Add Badges from Excel</h3>
    <p className="text-sm text-steel">Current exhibitor: <strong>{companyName}</strong>. Columns A: Company, B: Full Name, C: Designation. Existing badges are kept. Select only the matching company from the file.</p>
    <Field label="Excel file (.xlsx)" htmlFor="badge-import-file">
      <Input id="badge-import-file" type="file" accept=".xlsx" disabled={busy || disabled} onChange={e => { setFile(e.target.files?.[0] ?? null); setGroups([]); setSelected(""); setMessage(""); }} />
    </Field>
    <Button type="button" variant="outline" disabled={!file || busy || disabled} onClick={() => void preview()}>{busy ? "Reading…" : "Preview Excel"}</Button>
    {groups.length > 0 && <>
      <Field label="Company from Excel" htmlFor="badge-import-company">
        <Select id="badge-import-company" value={selected} onChange={e => { setSelected(e.target.value); setMessage(""); }}>
          <option value="">Select the matching company</option>
          {groups.map(g => <option key={g.company} value={g.company}>{g.company} ({g.persons.length})</option>)}
        </Select>
      </Field>
      {group && <><ul className="list-disc pl-5 text-sm">{group.persons.map((p, i) => <li key={i}>{p.name} — {p.designation}</li>)}</ul>
        <Button type="button" variant="outline" disabled={disabled} onClick={appendGroup}>Add these {group.persons.length} badges to {companyName}</Button></>}
    </>}
    {message && <p role="status" className="text-sm font-medium break-words">{message}</p>}
  </div>;
}
