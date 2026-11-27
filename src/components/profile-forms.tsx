"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";
import { saveStallAction, setConsentAction, setOptOutAction, updateProfileAction } from "@/app/actions/portal";
import { profileSchema, type ProfileInput } from "@/lib/schemas";
import { SCHEMES, SCHEME_LABELS } from "@/lib/constants";
import { getPath } from "@/components/modules/module-frame";

type Msg = { tone: "ok" | "bad"; text: string } | null;

export function ProfileForm({ initial, version, companyId }: { initial: ProfileInput; version: number; companyId?: string }) {
  const router = useRouter();
  const [msg, setMsg] = React.useState<Msg>(null);
  const form = useForm<ProfileInput>({ defaultValues: initial, resolver: zodResolver(profileSchema) as never });
  const sameBilling = useWatch({ control: form.control, name: "billingSameAsAddress" });
  const err = (p: string) => (getPath(form.formState.errors, p) as { message?: string } | undefined)?.message;

  const onSubmit = form.handleSubmit(async (values) => {
    setMsg(null);
    const res = await updateProfileAction({ ...values, companyId, expectedVersion: version });
    if (res.ok) {
      setMsg({ tone: "ok", text: res.message ?? "Saved." });
      router.refresh();
    } else {
      for (const f of res.fieldErrors ?? []) form.setError(f.path as never, { message: f.message });
      setMsg({ tone: "bad", text: res.error });
    }
  });

  const addr = (prefix: "address" | "billingAddress") => (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Address Line 1" htmlFor={`${prefix}-1`} required error={err(prefix) ?? err(`${prefix}.line1`)} className="sm:col-span-2">
        <Input id={`${prefix}-1`} autoComplete="address-line1" {...form.register(`${prefix}.line1`)} />
      </Field>
      <Field label="Address Line 2" htmlFor={`${prefix}-2`} className="sm:col-span-2">
        <Input id={`${prefix}-2`} autoComplete="address-line2" {...form.register(`${prefix}.line2`)} />
      </Field>
      <Field label="City" htmlFor={`${prefix}-city`} required>
        <Input id={`${prefix}-city`} autoComplete="address-level2" {...form.register(`${prefix}.city`)} />
      </Field>
      <Field label="State" htmlFor={`${prefix}-state`}>
        <Input id={`${prefix}-state`} autoComplete="address-level1" {...form.register(`${prefix}.state`)} />
      </Field>
      <Field label="PIN Code" htmlFor={`${prefix}-pin`}>
        <Input id={`${prefix}-pin`} autoComplete="postal-code" {...form.register(`${prefix}.postalCode`)} />
      </Field>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Legal Company Name" htmlFor="legalName" required error={err("legalName")}>
          <Input id="legalName" autoComplete="organization" {...form.register("legalName")} />
        </Field>
        <Field label="Display Name" htmlFor="displayName" required error={err("displayName")}>
          <Input id="displayName" {...form.register("displayName")} />
        </Field>
      </div>
      {addr("address")}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Country" htmlFor="country" required error={err("country")}>
          <Input id="country" autoComplete="country-name" {...form.register("country")} />
        </Field>
        <Field label="Website" htmlFor="website" error={err("website")}>
          <Input id="website" inputMode="url" placeholder="www.example.com" {...form.register("website")} />
        </Field>
        <Field label="GSTIN" htmlFor="gstin" error={err("gstin")}>
          <Input id="gstin" className="uppercase" maxLength={15} {...form.register("gstin")} />
        </Field>
        <Field label="IEC" htmlFor="iec" error={err("iec")}>
          <Input id="iec" className="uppercase" maxLength={10} {...form.register("iec")} />
        </Field>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-bold uppercase tracking-wide text-ink-2">Primary Contact</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Name" htmlFor="c-name" required error={err("contact.name")}>
            <Input id="c-name" autoComplete="name" {...form.register("contact.name")} />
          </Field>
          <Field label="Designation" htmlFor="c-des">
            <Input id="c-des" autoComplete="organization-title" {...form.register("contact.designation")} />
          </Field>
          <Field label="Mobile Number" htmlFor="c-phone" required error={err("contact.phone")}>
            <Input id="c-phone" type="tel" autoComplete="tel" {...form.register("contact.phone")} />
          </Field>
          <Field label="Email" htmlFor="c-email" required error={err("contact.email")}>
            <Input id="c-email" type="email" autoComplete="email" {...form.register("contact.email")} />
          </Field>
        </div>
      </fieldset>
      <Checkbox id="billingSame" label="Billing address same as company address" {...form.register("billingSameAsAddress")} />
      {!sameBilling ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-bold uppercase tracking-wide text-ink-2">Billing Address</legend>
          {addr("billingAddress")}
        </fieldset>
      ) : null}
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      <Button type="submit" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Saving…" : "Save Profile"}
      </Button>
    </form>
  );
}

export function StallForm({
  initial,
  version,
  companyId,
  readOnly,
}: {
  initial: { stallNumber: string; hall: string; zone: string; areaSqm: string; scheme: string };
  version?: number;
  companyId?: string;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [msg, setMsg] = React.useState<Msg>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (version && !window.confirm("Forms that depend on the stall will be flagged for review. Continue?")) return;
    setBusy(true);
    const res = await saveStallAction({
      stallNumber: String(fd.get("stallNumber") ?? ""),
      hall: String(fd.get("hall") ?? ""),
      zone: String(fd.get("zone") ?? ""),
      areaSqm: String(fd.get("areaSqm") ?? ""),
      scheme: String(fd.get("scheme") ?? "") as never,
      companyId,
      expectedVersion: version,
    });
    setBusy(false);
    if (res.ok) {
      setErrors({});
      setMsg({ tone: "ok", text: res.message ?? "Saved." });
      router.refresh();
    } else {
      setErrors(Object.fromEntries((res.fieldErrors ?? []).map((f) => [f.path, f.message])));
      setMsg({ tone: "bad", text: res.error });
    }
  }
  const roCls = readOnly ? "border-transparent bg-mist font-semibold text-ink disabled:bg-mist disabled:text-ink" : "";
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <fieldset disabled={readOnly || busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Stall Number" htmlFor="stallNumber" required={!readOnly} error={errors.stallNumber}>
          <Input id="stallNumber" name="stallNumber" defaultValue={initial.stallNumber} className={`uppercase ${roCls}`} />
        </Field>
        <Field label="Hall" htmlFor="hall" required={!readOnly} error={errors.hall}>
          <Input id="hall" name="hall" defaultValue={initial.hall} className={`uppercase ${roCls}`} />
        </Field>
        <Field label="Area (m²)" htmlFor="areaSqm" required={!readOnly} error={errors.areaSqm}>
          <Input id="areaSqm" name="areaSqm" inputMode="decimal" defaultValue={initial.areaSqm} className={roCls} />
        </Field>
        <Field label="Scheme" htmlFor="scheme" required={!readOnly} error={errors.scheme}>
          <Select id="scheme" name="scheme" defaultValue={initial.scheme} className={roCls}>
            <option value="">Select…</option>
            {SCHEMES.map((s) => (
              <option key={s} value={s}>
                {SCHEME_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Zone" htmlFor="zone">
          <Input id="zone" name="zone" defaultValue={initial.zone} className={roCls} />
        </Field>
      </fieldset>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      {!readOnly ? (
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save Stall Details"}
        </Button>
      ) : null}
    </form>
  );
}

function useToggle() {
  const router = useRouter();
  const [msg, setMsg] = React.useState<Msg>(null);
  const [busy, setBusy] = React.useState(false);
  const run = async (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? { tone: "ok", text: res.message ?? "Saved." } : { tone: "bad", text: res.error ?? "Failed" });
    router.refresh();
  };
  return { msg, busy, run };
}

/** Publication consent for directory and marketing assets (exhibitor only). */
export function MarketingConsent({ consent, since }: { consent: boolean; since: string | null }) {
  const { msg, busy, run } = useToggle();
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          {consent ? (
            <>
              <strong>Consent given</strong>
              {since ? <span className="text-steel"> · {new Date(since).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span> : null}
            </>
          ) : (
            <strong>Consent not given</strong>
          )}
        </p>
        <Button variant={consent ? "outline" : "primary"} size="sm" disabled={busy} onClick={() => void run(() => setConsentAction(!consent))}>
          {consent ? "Withdraw Consent" : "Give Consent"}
        </Button>
      </div>
      <p className="text-steel">I consent to the organizers publishing our directory entry and marketing assets in exhibition promotions.</p>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
    </div>
  );
}

/** Opt-out of marketing messages; operational messages are unaffected. */
export function CommunicationPreference({ optOut }: { optOut: boolean }) {
  const { msg, busy, run } = useToggle();
  return (
    <div className="space-y-3 text-sm">
      <Checkbox id="marketing-messages" label="Receive promotional messages from the organizers" checked={!optOut} disabled={busy} onChange={(e) => void run(() => setOptOutAction(!e.target.checked))} />
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
    </div>
  );
}
