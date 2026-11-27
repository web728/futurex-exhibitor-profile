"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Checkbox, Field, Input, Table, Td, Textarea, Th } from "@/components/ui";
import { commitImportAction, previewImportAction } from "@/app/actions/admin";
import type { PreviewRow } from "@/server/services/accounts";
import { SCHEME_LABELS, type Scheme } from "@/lib/constants";

export function ImportPanel() {
  const router = useRouter();
  const [rows, setRows] = React.useState<PreviewRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [sendInvite, setSendInvite] = React.useState(true);
  const [result, setResult] = React.useState<{ created: { rowNumber: number; email: string }[]; failed: { rowNumber: number; email: string; error: string }[] } | null>(null);

  async function preview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await previewImportAction(new FormData(e.currentTarget));
    setBusy(false);
    if (res.ok) setRows(res.rows);
    else {
      setRows(null);
      setError(res.error);
    }
  }

  async function commit() {
    if (!rows) return;
    const valid = rows.filter((r) => !r.errors.length);
    if (!window.confirm(`Create ${valid.length} exhibitor account(s)${sendInvite ? " and send invitations" : ""}? Rows with errors are skipped.`)) return;
    setBusy(true);
    const res = await commitImportAction(valid, sendInvite);
    setBusy(false);
    if (res.ok) {
      setResult(res.data);
      setRows(null);
      router.refresh();
    } else setError(res.error);
  }

  const valid = rows?.filter((r) => !r.errors.length).length ?? 0;
  return (
    <div className="space-y-4">
      <form onSubmit={preview} className="space-y-3">
        <Field label="Paste a List" htmlFor="import-text" hint="One exhibitor per line: email, company name, stall, hall, area m², scheme (comma or tab separated). Only email is required.">
          <Textarea id="import-text" name="text" rows={6} placeholder={"ops@acme-mining.example.com, Acme Mining Pvt Ltd, A12, H1, 9, Indoor Shell\nsales@beta.example.com, Beta Equipment Ltd"} />
        </Field>
        <Field label="Or Upload XLSX" htmlFor="import-file" hint={<>Max 5 MB, first sheet, header row required. <a className="underline" href="/api/import-template">Download Template</a></>}>
          <Input id="import-file" name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
        </Field>
        <Button type="submit" variant="dark" disabled={busy}>
          {busy ? "Checking…" : "Validate and Preview"}
        </Button>
      </form>
      {error ? <Alert tone="bad">{error}</Alert> : null}
      {result ? (
        <Alert tone={result.failed.length ? "warn" : "ok"} title={`${result.created.length} created, ${result.failed.length} skipped`}>
          {result.failed.length ? (
            <ul className="list-disc pl-5">
              {result.failed.slice(0, 20).map((f) => (
                <li key={f.rowNumber}>
                  Row {f.rowNumber} {f.email}: {f.error}
                </li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}
      {rows ? (
        <div className="space-y-3">
          <p className="text-sm">
            <strong>{valid}</strong> valid · <strong className="text-bad">{rows.length - valid}</strong> with errors. Nothing has been created yet.
          </p>
          <Table>
            <thead>
              <tr>
                <Th>Row</Th>
                <Th>Email</Th>
                <Th>Company</Th>
                <Th>Stall</Th>
                <Th>Result</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.rowNumber} className={r.errors.length ? "bg-bad-soft/50" : ""}>
                  <Td className="tabular">{r.rowNumber}</Td>
                  <Td>{r.email || "—"}</Td>
                  <Td>{r.companyName || <span className="text-steel">(exhibitor will enter)</span>}</Td>
                  <Td>{r.stallNumber ? `${r.hall}/${r.stallNumber} · ${r.areaSqm} m² · ${r.scheme ? SCHEME_LABELS[r.scheme as Scheme] : ""}` : "—"}</Td>
                  <Td>
                    {r.errors.length ? (
                      <ul className="text-xs font-semibold text-bad">
                        {r.errors.map((e, i) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    ) : (
                      <Badge tone="ok">OK</Badge>
                    )}
                    {r.warnings.map((w, i) => (
                      <p key={i} className="text-xs text-warn">
                        {w}
                      </p>
                    ))}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Checkbox id="send-invite" label="Send Invitation Emails" checked={sendInvite} onChange={(e) => setSendInvite(e.target.checked)} />
          <Button onClick={() => void commit()} disabled={busy || valid === 0}>
            Create {valid} account(s)
          </Button>
        </div>
      ) : null}
    </div>
  );
}
