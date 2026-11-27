"use client";

import * as React from "react";
import { useActionState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash } from "lucide-react";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { FormMessage, SubmitButton, type FormState } from "@/components/form-bits";

export interface ListField {
  key: string;
  label: string;
  type: "text" | "textarea" | "checkbox" | "select" | "datetime";
  options?: { value: string; label: string }[];
  wide?: boolean;
}

type Item = Record<string, string | boolean | null>;

export function ListEditor({
  fields,
  initial,
  action,
  disabled,
  addLabel,
  emptyItem,
}: {
  fields: ListField[];
  initial: Item[];
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  disabled?: boolean;
  addLabel: string;
  emptyItem: Item;
}) {
  const [items, setItems] = React.useState<Item[]>(initial);
  const [state, formAction] = useActionState(action, null);
  const set = (i: number, k: string, v: string | boolean) => setItems((arr) => arr.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const move = (i: number, d: -1 | 1) =>
    setItems((arr) => {
      const j = i + d;
      if (j < 0 || j >= arr.length) return arr;
      const c = [...arr];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="json" value={JSON.stringify(items.map((it) => Object.fromEntries(Object.entries(it).map(([k, v]) => [k, v === null ? null : v]))))} />
      <fieldset disabled={disabled} className="space-y-3">
        {items.map((it, i) => (
          <div key={i} className="grid gap-2 border border-line p-3 md:grid-cols-4">
            {fields.map((f) => {
              const id = `${f.key}-${i}`;
              const v = it[f.key];
              return (
                <div key={f.key} className={f.wide || f.type === "textarea" ? "md:col-span-4" : ""}>
                  {f.type === "checkbox" ? (
                    <label htmlFor={id} className="flex items-center gap-2 pt-6 text-sm">
                      <input id={id} type="checkbox" checked={!!v} onChange={(e) => set(i, f.key, e.target.checked)} className="accent-ink" /> {f.label}
                    </label>
                  ) : (
                    <>
                      <label htmlFor={id} className="text-xs font-semibold">
                        {f.label}
                      </label>
                      {f.type === "textarea" ? (
                        <Textarea id={id} rows={3} value={String(v ?? "")} onChange={(e) => set(i, f.key, e.target.value)} />
                      ) : f.type === "select" ? (
                        <Select id={id} value={String(v ?? "")} onChange={(e) => set(i, f.key, e.target.value)}>
                          {f.options?.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Input id={id} type={f.type === "datetime" ? "datetime-local" : "text"} value={String(v ?? "")} onChange={(e) => set(i, f.key, e.target.value)} />
                      )}
                    </>
                  )}
                </div>
              );
            })}
            <div className="flex gap-1 md:col-span-4 md:justify-end">
              <Button variant="ghost" size="sm" onClick={() => move(i, -1)} aria-label={`Move item ${i + 1} up`}>
                <ChevronUp aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => move(i, 1)} aria-label={`Move item ${i + 1} down`}>
                <ChevronDown aria-hidden />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setItems((a) => a.filter((_, j) => j !== i))} aria-label={`Remove item ${i + 1}`}>
                <Trash aria-hidden /> Remove
              </Button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setItems((a) => [...a, { ...emptyItem }])}>
            <Plus aria-hidden /> {addLabel}
          </Button>
          <SubmitButton size="sm" variant="dark">
            Save
          </SubmitButton>
        </div>
      </fieldset>
      <FormMessage state={state} />
    </form>
  );
}
