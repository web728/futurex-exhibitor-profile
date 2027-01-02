"use client";

import * as React from "react";
import Image from "next/image";
import { useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { Plus, Trash } from "lucide-react";
import { Badge, Button, Field, Input, Table, Td, Th } from "@/components/ui";
import { BadgeImport } from "@/components/admin/badge-import";
import { ModuleFrame, errorAt, type FrameView } from "./module-frame";
import { FASCIA_MAX_CHARS, fasciaNonSpaceLength, normalizeFascia } from "@/lib/text";
import { computeFurnitureTotals, computePowerTotals } from "@/lib/calc";
import { formatMoney, type Currency } from "@/lib/currency";
import type { BadgesData, FasciaData, FurnitureData, PossessionData, PowerData } from "@/lib/schemas";

type Mode = "exhibitor" | "admin";

/** Exact wording required for chargeable services (furniture and power). */
export const PRO_FORMA_NOTE = "A pro forma invoice will be issued by the organizers.";

// ---------------------------------------------------------------------------
// Fascia Name
// ---------------------------------------------------------------------------
export function FasciaForm({ view, mode }: { view: FrameView<FasciaData>; mode: Mode }) {
  return (
    <ModuleFrame view={view} mode={mode}>
      {(form) => <FasciaFields form={form} />}
    </ModuleFrame>
  );
}

function FasciaFields({ form }: { form: UseFormReturn<FasciaData> }) {
  const name = useWatch({ control: form.control, name: "name" }) ?? "";
  const normalized = normalizeFascia(name);
  const count = fasciaNonSpaceLength(normalized);
  const over = count > FASCIA_MAX_CHARS;
  return (
    <div className="grid max-w-4xl gap-6 md:grid-cols-2">
      <Field label="Fascia Name" htmlFor="fascia-name" required error={errorAt(form, "name")}>
        <Input id="fascia-name" autoComplete="off" maxLength={80} className="uppercase" {...form.register("name")} aria-describedby="fascia-count" />
        <p id="fascia-count" className={over ? "text-xs font-bold text-bad" : "text-xs text-steel"} aria-live="polite">
          {count} / {FASCIA_MAX_CHARS} characters, excluding spaces
        </p>
      </Field>
      <div>
        <p className="text-sm font-semibold">Preview</p>
        <div className="mt-1.5 border-x-[10px] border-t-[10px] border-[#d7d7d6] bg-white px-3 py-4 text-center">
          <p className="break-words text-xl font-bold tracking-[0.08em]" style={{ fontFamily: "Helvetica, Arial, sans-serif" }}>
            {normalized || <span className="text-steel/60">YOUR COMPANY NAME</span>}
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Furniture and Fittings
// ---------------------------------------------------------------------------
export interface CatalogueEntry {
  id: string;
  name: string;
  description: string;
  unitPricePaise: number | null;
  enabled: boolean;
  image: string;
  imageCredit: string;
}

export function FurnitureForm({ view, mode, catalogue, gstBps, currency = "INR" }: { view: FrameView<FurnitureData>; mode: Mode; catalogue: CatalogueEntry[]; gstBps: number; currency?: Currency }) {
  // Show every enabled item (and any disabled item already in the draft) with a quantity box.
  const existing = new Map(view.data.lines.map((l) => [l.itemId, l.qty]));
  const items = catalogue.filter((c) => c.enabled || existing.has(c.id));
  const data: FurnitureData = { lines: items.map((c) => ({ itemId: c.id, qty: existing.get(c.id) ?? 0 })) };
  return (
    <ModuleFrame view={{ ...view, data }} mode={mode}>
      {(form) => <FurnitureFields form={form} items={items} gstBps={gstBps} currency={currency} />}
    </ModuleFrame>
  );
}

function FurnitureImage({ source }: { source: string }) {
  const [failed, setFailed] = React.useState(false);
  const src = failed ? "/furniture/generic.svg" : source;
  return <Image src={src} alt="" fill sizes="80px" className="object-contain p-1" unoptimized onError={() => setFailed(true)} />;
}

function FurnitureFields({ form, items, gstBps, currency }: { form: UseFormReturn<FurnitureData>; items: CatalogueEntry[]; gstBps: number; currency: Currency }) {
  const lines = useWatch({ control: form.control, name: "lines" }) ?? [];
  const totals = computeFurnitureTotals(
    items.map((it, i) => ({ itemId: it.id, name: it.name, unitPricePaise: it.unitPricePaise ?? 0, qty: Number.isInteger(Number(lines[i]?.qty)) ? Number(lines[i]?.qty) : 0 })),
    gstBps,
  );
  const representative = items.some((i) => i.image.startsWith("/furniture/"));
  return (
    <div className="space-y-4">
      {errorAt(form, "lines") ? (
        <p role="alert" className="text-sm font-semibold text-bad">
          {errorAt(form, "lines")}
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((it, i) => (
          <li key={it.id} className="flex gap-3 border border-line p-3">
            <div className="relative h-20 w-20 shrink-0 bg-mist">
              <FurnitureImage key={it.image} source={it.image} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">{it.name}</p>
              {it.description ? <p className="text-xs text-steel">{it.description}</p> : null}
              <p className="mt-1 text-sm font-semibold tabular">
                {it.unitPricePaise === null ? "USD rate not configured" : formatMoney(it.unitPricePaise, currency)} <span className="text-xs font-normal text-steel">+ GST</span>
              </p>
              {!it.enabled ? <Badge tone="warn">Unavailable</Badge> : null}
              <input type="hidden" {...form.register(`lines.${i}.itemId` as const)} />
              <div className="mt-1.5 flex items-center gap-2">
                <label htmlFor={`qty-${it.id}`} className="text-xs font-semibold">
                  Qty
                </label>
                <Input
                  id={`qty-${it.id}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={999}
                  step={1}
                  className="h-9 w-20"
                  {...form.register(`lines.${i}.qty` as const, { setValueAs: (v) => (v === "" || v === null ? 0 : Number(v)) })}
                />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {representative ? <p className="text-xs text-steel">Images are representative.</p> : null}
      {items.some((it, i) => it.unitPricePaise === null && Number(lines[i]?.qty) > 0) ? <p role="alert" className="text-sm text-bad">Contact the organizer for missing USD rates.</p> : <TotalsBox subtotal={totals.subtotalPaise} gst={totals.gstPaise} total={totals.totalPaise} gstBps={gstBps} note={PRO_FORMA_NOTE} currency={currency} />}
    </div>
  );
}

export function TotalsBox({ subtotal, gst, total, gstBps, note, currency = "INR" }: { subtotal: number; gst: number; total: number; gstBps: number; note?: string; currency?: Currency }) {
  return (
    <div className="ml-auto w-full max-w-sm border-2 border-ink">
      <dl className="tabular divide-y divide-line text-sm">
        <div className="flex justify-between px-4 py-2">
          <dt>Subtotal</dt>
          <dd>{formatMoney(subtotal, currency)}</dd>
        </div>
        <div className="flex justify-between px-4 py-2">
          <dt>GST {gstBps / 100}%</dt>
          <dd>{formatMoney(gst, currency)}</dd>
        </div>
        <div className="flex justify-between bg-ink px-4 py-2 font-bold text-white">
          <dt>Total</dt>
          <dd>{formatMoney(total, currency)}</dd>
        </div>
      </dl>
      {note ? <p className="border-t border-line px-4 py-2 text-xs text-steel">{note}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Power Requirements
// ---------------------------------------------------------------------------
export function PowerForm({ view, mode, rates, gstBps, currency = "INR" }: { view: FrameView<PowerData>; mode: Mode; rates: { singlePhasePaisePerKw: number | null; threePhasePaisePerKw: number | null }; gstBps: number; currency?: Currency }) {
  return (
    <ModuleFrame view={view} mode={mode}>
      {(form) => <PowerFields form={form} rates={rates} gstBps={gstBps} currency={currency} />}
    </ModuleFrame>
  );
}

function PowerFields({ form, rates, gstBps, currency = "INR" }: { form: UseFormReturn<PowerData>; rates: { singlePhasePaisePerKw: number | null; threePhasePaisePerKw: number | null }; gstBps: number; currency?: Currency }) {
  const v = useWatch({ control: form.control }) as PowerData;
  let totals: ReturnType<typeof computePowerTotals> | null = null;
  try {
    if (rates.singlePhasePaisePerKw !== null && rates.threePhasePaisePerKw !== null) totals = computePowerTotals(v, { singlePhasePaisePerKw: rates.singlePhasePaisePerKw, threePhasePaisePerKw: rates.threePhasePaisePerKw }, gstBps);
  } catch {
    totals = null;
  }
  const row = (phase: "single" | "three", label: string, rate: number | null) => (
    <tr>
      <Td className="font-semibold">{label}</Td>
      <Td className="tabular whitespace-nowrap">{rate === null ? "Rate pending" : formatMoney(rate, currency)} / kW</Td>
      {(["buildupKw", "showKw"] as const).map((f) => (
        <Td key={f}>
          <label className="sr-only" htmlFor={`${phase}-${f}`}>
            {label} {f === "buildupKw" ? "buildup" : "exhibition period"} kW
          </label>
          <Input id={`${phase}-${f}`} inputMode="decimal" placeholder="0" className="h-9 w-24" {...form.register(`${phase}.${f}` as const)} aria-invalid={!!errorAt(form, `${phase}.${f}`)} />
          {errorAt(form, `${phase}.${f}`) ? <p className="text-xs text-bad">{errorAt(form, `${phase}.${f}`)}</p> : null}
        </Td>
      ))}
      <Td className="tabular text-right">{totals ? (totals[phase].totalCentiKw / 100).toFixed(2) : "—"}</Td>
      <Td className="tabular text-right">{totals ? formatMoney(totals[phase].amountPaise, currency) : "—"}</Td>
    </tr>
  );
  return (
    <div className="space-y-4">
      <Table>
        <thead>
          <tr>
            <Th>Phase</Th>
            <Th>Rate</Th>
            <Th>Buildup (kW)</Th>
            <Th>Exhibition Period (kW)</Th>
            <Th className="text-right">Total (kW)</Th>
            <Th className="text-right">Amount</Th>
          </tr>
        </thead>
        <tbody>
          {row("single", "Single Phase (230 V)", rates.singlePhasePaisePerKw)}
          {row("three", "Three Phase (400/440 V)", rates.threePhasePaisePerKw)}
        </tbody>
      </Table>
      <p className="text-xs text-steel">kW values up to 2 decimal places.</p>
      {rates.singlePhasePaisePerKw === null || rates.threePhasePaisePerKw === null ? <p role="alert" className="text-sm text-bad">USD power rates are pending organizer confirmation.</p> : null}
      {totals ? <TotalsBox subtotal={totals.subtotalPaise} gst={totals.gstPaise} total={totals.totalPaise} gstBps={gstBps} note={PRO_FORMA_NOTE} currency={currency} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Exhibitor Badges
// ---------------------------------------------------------------------------
export function BadgesForm({ view, mode, cap, companyName }: { view: FrameView<BadgesData>; mode: Mode; cap: number; companyName: string }) {
  const data = view.data.persons.length ? view.data : { persons: [{ name: "", designation: "" }] };
  return (
    <ModuleFrame view={{ ...view, data }} mode={mode}>
      {(form, { disabled }) => <BadgesFields form={form} cap={cap} mode={mode} companyName={companyName} disabled={disabled} />}
    </ModuleFrame>
  );
}

function BadgesFields({ form, cap, mode, companyName, disabled }: { form: UseFormReturn<BadgesData>; cap: number; mode: Mode; companyName: string; disabled: boolean }) {
  const { fields, append, remove, replace } = useFieldArray({ control: form.control, name: "persons" });
  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-sm">
        Badge Entitlement: <strong className="tabular">{cap}</strong>
        <span className="text-steel"> · Rows: {fields.length} · Available: {Math.max(0, cap - fields.length)}</span>
      </p>
      {errorAt(form, "persons") ? (
        <p role="alert" className="text-sm font-semibold text-bad">
          {errorAt(form, "persons")}
        </p>
      ) : null}
      {mode === "admin" && <BadgeImport companyName={companyName} cap={cap} getCurrent={() => form.getValues("persons")} onAppend={replace} disabled={disabled} />}
      <ol className="space-y-2">
        {fields.map((f, i) => (
          <li key={f.id} className="grid items-end gap-2 border border-line p-3 sm:grid-cols-[1.5rem_1fr_1fr_auto]">
            <span className="pb-2 text-sm font-bold text-steel">{i + 1}</span>
            <Field label="Full Name" htmlFor={`p-${i}-name`} required error={errorAt(form, `persons.${i}.name`)}>
              <Input id={`p-${i}-name`} autoComplete="off" {...form.register(`persons.${i}.name` as const)} />
            </Field>
            <Field label="Designation" htmlFor={`p-${i}-des`} required error={errorAt(form, `persons.${i}.designation`)}>
              <Input id={`p-${i}-des`} autoComplete="off" {...form.register(`persons.${i}.designation` as const)} />
            </Field>
            <Button variant="ghost" onClick={() => remove(i)} aria-label={`Remove badge ${i + 1}`}>
              <Trash aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <Button variant="outline" onClick={() => append({ name: "", designation: "" })} disabled={fields.length >= cap}>
        <Plus aria-hidden /> Add Badge
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stall Possession Authorization
// ---------------------------------------------------------------------------
export function PossessionForm({ view, mode }: { view: FrameView<PossessionData>; mode: Mode }) {
  return (
    <ModuleFrame view={view} mode={mode}>
      {(form) => (
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <Field label="Authorized Representative" htmlFor="rep-name" required error={errorAt(form, "representativeName")}>
            <Input id="rep-name" autoComplete="name" {...form.register("representativeName")} />
          </Field>
          <Field label="Designation" htmlFor="rep-des" error={errorAt(form, "designation")}>
            <Input id="rep-des" {...form.register("designation")} />
          </Field>
          <Field label="Mobile Number" htmlFor="rep-phone" required error={errorAt(form, "phone")}>
            <Input id="rep-phone" type="tel" autoComplete="tel" {...form.register("phone")} />
          </Field>
          <Field label="Email" htmlFor="rep-email" error={errorAt(form, "email")}>
            <Input id="rep-email" type="email" autoComplete="email" {...form.register("email")} />
          </Field>
        </div>
      )}
    </ModuleFrame>
  );
}
