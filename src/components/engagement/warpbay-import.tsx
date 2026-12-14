"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { publishPortalChange } from "@/components/shell/portal-sync";
type Result = { row: number; ok: boolean; message: string };
const TEMPLATE = "badge_code\tvisitor_id\tname\tdesignation\tcompany\temail\tphone\tshare_contact\tinterests\n";
export function WarpBayImport() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/tab-separated-values;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "visitor-list-template.tsv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; setError(""); setResults([]); setBusy(true);
    try {
      const lines = value.split(/\r?\n/).filter((line) => line.trim()).filter((line, index) => index !== 0 || !/^badge_code\t/i.test(line));
      if (!lines.length || lines.length > 100) throw new Error("Paste between 1 and 100 visitor rows per import.");
      const rows = lines.map((line, i) => {
        const fields = line.split("\t");
        if (fields.length < 5 || fields.length > 9) throw new Error(`Row ${i + 1}: expected 5–9 tab-separated columns. Copy from Excel using the template.`);
        const share = (fields[7] || "").trim().toLowerCase();
        if (!["", "yes", "no", "true", "false"].includes(share)) throw new Error(`Row ${i + 1}: contact sharing must be yes/no or blank.`);
        return { badge: fields.slice(0, 5).join("\t"), email: (fields[5] || "").trim(), phone: (fields[6] || "").trim(), shareContact: share === "yes" || share === "true", interests: (fields[8] || "").trim() };
      });
      const response = await fetch("/api/engagement/staff", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "warpbay-import", confirmed, rows }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Import failed.");
      setResults(data.results); if (data.results.every((r: Result) => r.ok)) { setValue(""); setConfirmed(false); }
      publishPortalChange(); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Import failed. Keep the original roster and retry."); }
    finally { setBusy(false); }
  }
  return <section className="rounded-lg border bg-white p-4 space-y-3">
    <h2 className="text-lg font-bold">Import verified visitors</h2>
    <p className="text-sm text-neutral-600">No new registration needed. Use an authorized visitor badge provider export containing the two exact QR identifiers and the visitor details. Copy the columns from Excel in template order. Email, phone, sharing permission and interests are optional; never guess missing data. Existing pending booth leads are matched to their exact badge identity.</p>
    <button type="button" onClick={downloadTemplate} className="rounded border px-3 py-2 text-sm font-semibold">Download visitor list template</button>
    <form onSubmit={save} data-sync-dirty={value.trim() ? "true" : "false"} aria-busy={busy} className="space-y-3">
      <label className="block text-sm font-semibold" htmlFor="roster">Paste verified visitor list (up to 100 rows)</label>
      <textarea id="roster" value={value} onChange={(event) => setValue(event.target.value)} rows={5} maxLength={100000} required className="w-full rounded border p-3 font-mono text-xs" placeholder="badge_code [TAB] visitor_id [TAB] name [TAB] designation [TAB] company [TAB] email [TAB] phone [TAB] share_contact [TAB] interests"/>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required className="mt-1"/> I verified these rows against the organizer-authorized registration roster. Share contact details only where the visitor has agreed.</label>
      <button type="submit" disabled={busy || !confirmed || !value.trim()} className="rounded bg-amber-400 px-4 py-2 font-bold disabled:opacity-50">{busy ? "Importing…" : "Verify and import visitors"}</button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!!results.length && <div role="status" className="rounded border p-3 text-sm"><p className="font-bold">{results.filter((r) => r.ok).length} of {results.length} rows verified.</p><ul className="mt-2 space-y-1">{results.map((r) => <li key={r.row} className={r.ok ? "text-green-800" : "text-red-700"}>Row {r.row}: {r.message}</li>)}</ul></div>}
    </form>
  </section>;
}
