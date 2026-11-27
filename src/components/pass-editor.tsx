"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { Plus, Trash } from "lucide-react";
import { Alert, Button, Field, Input, Table, Td, Textarea, Th } from "@/components/ui";
import { savePassDraftAction, submitPassAction } from "@/app/actions/portal";
import { reconcilePassItems, type PassItem } from "@/lib/calc";
import type { PassDraft } from "@/lib/schemas";
import { getPath } from "@/components/modules/module-frame";

const EMPTY = { description: "", qty: "", unit: "pcs", serial: "", remarks: "" };

function toItems(d: PassDraft["items"]): PassItem[] {
  return d.filter((i) => i.description.trim()).map((i) => ({ description: i.description, qty: Number(i.qty) || 0, unit: i.unit, serial: i.serial || null }));
}

export function PassEditor({
  passId,
  type,
  initial,
  docVersion,
  version,
  readOnly,
  entryItems,
}: {
  passId: string;
  type: "material_entry" | "temporary_removal" | "exit";
  initial: PassDraft;
  docVersion: number;
  version: number;
  readOnly?: boolean;
  entryItems?: PassDraft["items"];
}) {
  const router = useRouter();
  const form = useForm<PassDraft>({ defaultValues: { ...initial, items: initial.items.length ? initial.items : [EMPTY] } });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
  const docRef = React.useRef(docVersion);
  const [msg, setMsg] = React.useState<{ tone: "ok" | "bad" | "warn"; text: string; list?: string[] } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState<string | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const items = (useWatch({ control: form.control, name: "items" }) ?? []) as PassDraft["items"];
  const warnings = type === "exit" && entryItems ? reconcilePassItems(toItems(entryItems), toItems(items)) : [];
  const err = (p: string) => (getPath(form.formState.errors, p) as { message?: string } | undefined)?.message;

  const save = React.useCallback(async () => {
    const res = await savePassDraftAction(passId, form.getValues(), docRef.current);
    if (res.ok) {
      docRef.current = res.data.docVersion;
      setSaved(new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).toUpperCase());
      return true;
    }
    setMsg({ tone: res.code === "conflict" ? "warn" : "bad", text: res.code === "conflict" ? "This pass was changed in another window. Reload the page." : res.error });
    return false;
  }, [form, passId]);

  React.useEffect(() => {
    if (readOnly) return;
    const unsubscribe = form.subscribe({
      formState: { values: true },
      callback: () => {
        setSaved(null);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void save(), 1200);
      },
    });
    return () => {
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [form, readOnly, save]);

  async function submit() {
    setBusy(true);
    setMsg(null);
    if (timer.current) clearTimeout(timer.current);
    if (!(await save())) {
      setBusy(false);
      return;
    }
    const res = await submitPassAction(passId, docRef.current);
    setBusy(false);
    if (res.ok) {
      setMsg({ tone: "ok", text: res.message ?? "Submitted." });
      router.refresh();
    } else {
      form.clearErrors();
      for (const f of res.fieldErrors ?? []) form.setError(f.path as never, { message: f.message });
      setMsg({ tone: "bad", text: res.error, list: res.fieldErrors?.map((f) => f.message) });
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="space-y-6"
      noValidate
    >
      <fieldset disabled={readOnly || busy} className="space-y-6">
        {type === "temporary_removal" ? (
          <Field label="Reason for Removal" htmlFor="reason" required error={err("reason")}>
            <Textarea id="reason" rows={2} {...form.register("reason")} />
          </Field>
        ) : null}
        <div>
          <p className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-2">Items {err("items") ? <span className="text-bad">– {err("items")}</span> : null}</p>
          <Table>
            <thead>
              <tr>
                <Th className="w-10">#</Th>
                <Th>Description</Th>
                <Th className="w-24">Qty</Th>
                <Th className="w-28">Unit</Th>
                <Th>Serial Number</Th>
                <Th>Remarks</Th>
                <Th className="w-12">
                  <span className="sr-only">Remove</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f, i) => (
                <tr key={f.id}>
                  <Td className="tabular text-steel">{i + 1}</Td>
                  <Td>
                    <Input aria-label={`Item ${i + 1} description`} aria-invalid={!!err(`items.${i}.description`)} {...form.register(`items.${i}.description` as const)} />
                  </Td>
                  <Td>
                    <Input aria-label={`Item ${i + 1} quantity`} inputMode="decimal" aria-invalid={!!err(`items.${i}.qty`)} {...form.register(`items.${i}.qty` as const)} />
                  </Td>
                  <Td>
                    <Input aria-label={`Item ${i + 1} unit`} aria-invalid={!!err(`items.${i}.unit`)} {...form.register(`items.${i}.unit` as const)} />
                  </Td>
                  <Td>
                    <Input aria-label={`Item ${i + 1} serial number`} {...form.register(`items.${i}.serial` as const)} />
                  </Td>
                  <Td>
                    <Input aria-label={`Item ${i + 1} remarks`} {...form.register(`items.${i}.remarks` as const)} />
                  </Td>
                  <Td>
                    <Button variant="ghost" size="icon" onClick={() => remove(i)} aria-label={`Remove item ${i + 1}`}>
                      <Trash aria-hidden />
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Button className="mt-2" variant="outline" size="sm" onClick={() => append({ ...EMPTY })}>
            <Plus aria-hidden /> Add Item
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Vehicle Number" htmlFor="veh">
            <Input id="veh" className="uppercase" {...form.register("vehicleNumber")} />
          </Field>
          <Field label="Driver Name" htmlFor="drv">
            <Input id="drv" {...form.register("driverName")} />
          </Field>
          <Field label="Driver Mobile" htmlFor="drvp" error={err("driverPhone")}>
            <Input id="drvp" type="tel" {...form.register("driverPhone")} />
          </Field>
        </div>
      </fieldset>

      {type === "exit" && warnings.length ? (
        <Alert tone="warn" title="Differences from Material Entry Pass">
          <ul className="list-disc pl-5">
            {warnings.map((w, i) => (
              <li key={i}>
                {w.kind === "missing_on_exit" ? `"${w.description}" (${w.entryQty}) is missing` : w.kind === "quantity_differs" ? `"${w.description}": entry ${w.entryQty}, exit ${w.exitQty}` : `"${w.description}" (${w.exitQty}) was not on the entry pass`}
              </li>
            ))}
          </ul>
          <p className="mt-1">The organizers will review these differences.</p>
        </Alert>
      ) : null}

      {msg ? (
        <Alert tone={msg.tone} title={msg.text}>
          {msg.list?.length ? (
            <ul className="list-disc pl-5">
              {msg.list.slice(0, 8).map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}
      {!readOnly ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink pt-3">
          <p className="text-xs text-steel" aria-live="polite">
            {saved ? `Draft saved ${saved}` : null}
          </p>
          <Button type="submit" disabled={busy}>
            {busy ? "Submitting…" : version > 0 ? `Submit Version ${version + 1}` : "Submit for Approval"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
