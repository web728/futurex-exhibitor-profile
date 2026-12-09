"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, MapPin, UserRound, Save, LoaderCircle, ShieldCheck, Share2, ExternalLink } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Badge, Button, Checkbox, Field, Input, Select } from "@/components/ui";
import { saveStallAction, setConsentAction, setOptOutAction, updateProfileAction } from "@/app/actions/portal";
import { profileSchema, type ProfileInput } from "@/lib/schemas";
import { SOCIAL_PLATFORMS, normalizeSocialLink } from "@/lib/social-links";
import { SCHEMES, SCHEME_LABELS } from "@/lib/constants";
import { getPath } from "@/components/modules/module-frame";
import { RECORD_CONFLICT_MESSAGE, REQUEST_UNCERTAIN_MESSAGE, snapshotDecision } from "@/lib/record-sync";
import { publishPortalChange } from "@/components/shell/portal-sync";

type Msg = { tone: "ok" | "bad"; text: string } | null;

const gridClass = "grid min-w-0 gap-3.5 sm:grid-cols-2 xl:grid-cols-4";
const sectionClass = "min-w-0 space-y-4 border-t border-line pt-4";
const actionClass = "h-auto min-h-10 w-full whitespace-normal px-4 py-2 text-sm leading-snug sm:w-auto";

function loadLatestVersion() {
  if (window.confirm("Load the latest saved record? Copy any unsaved changes first.")) window.location.reload();
}

function SaveIcon({ busy }: { busy: boolean }) {
  return busy ? <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" /> : <Save className="size-4 shrink-0" aria-hidden="true" />;
}

export function ProfileForm({ initial, version, companyId }: { initial: ProfileInput; version: number; companyId?: string }) {
  const router = useRouter();
  const [msg, setMsg] = React.useState<Msg>(null);
  const form = useForm<ProfileInput>({ defaultValues: initial, resolver: zodResolver(profileSchema) as never });
  const sameBilling = useWatch({ control: form.control, name: "billingSameAsAddress" });
  const err = (p: string) => (getPath(form.formState.errors, p) as { message?: string } | undefined)?.message;

  const saving = React.useRef(false);
  const versionRef = React.useRef(version);
  const applied = React.useRef(version);
  const [conflicted, setConflicted] = React.useState(false);
  const dirty = form.formState.isDirty;
  const submitting = form.formState.isSubmitting;
  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || conflicted) return;
      const decision = snapshotDecision({ currentVersion: versionRef.current, incomingVersion: version, changed: version !== applied.current, dirty, busy: saving.current || submitting });
      if (decision === "conflict") { setConflicted(true); setMsg({ tone: "bad", text: RECORD_CONFLICT_MESSAGE }); }
      if (decision === "adopt") { versionRef.current = version; applied.current = version; form.reset(initial); }
    });
    return () => { cancelled = true; };
  }, [version, initial, dirty, submitting, conflicted, form]);
  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || conflicted) return;
    saving.current = true;
    setMsg(null);
    try {
      await form.handleSubmit(async (values) => {
        const res = await updateProfileAction({ ...values, companyId, expectedVersion: versionRef.current });
        if (res.ok) {
          versionRef.current = res.data.version;
          form.reset(values);
          setMsg({ tone: "ok", text: res.message ?? "Saved." });
          publishPortalChange();
          router.refresh();
        } else {
          for (const f of res.fieldErrors ?? []) form.setError(f.path as never, { message: f.message });
          if (res.code === "conflict") setConflicted(true);
          setMsg({ tone: "bad", text: res.code === "conflict" ? RECORD_CONFLICT_MESSAGE : res.error });
        }
      })(event);
    } catch {
      setMsg({ tone: "bad", text: REQUEST_UNCERTAIN_MESSAGE });
    } finally {
      saving.current = false;
    }
  }

  const addr = (prefix: "address" | "billingAddress") => (
    <div className={gridClass}>
      <Field label="Address Line 1" htmlFor={`${prefix}-1`} required error={err(prefix) ?? err(`${prefix}.line1`)} className="sm:col-span-2">
        <Input id={`${prefix}-1`} autoComplete="address-line1" {...form.register(`${prefix}.line1`)} />
      </Field>
      <Field label="Address Line 2" htmlFor={`${prefix}-2`} error={err(`${prefix}.line2`)} className="sm:col-span-2">
        <Input id={`${prefix}-2`} autoComplete="address-line2" {...form.register(`${prefix}.line2`)} />
      </Field>
      <Field label="City" htmlFor={`${prefix}-city`} required error={err(`${prefix}.city`)}>
        <Input id={`${prefix}-city`} autoComplete="address-level2" {...form.register(`${prefix}.city`)} />
      </Field>
      <Field label="State" htmlFor={`${prefix}-state`} error={err(`${prefix}.state`)}>
        <Input id={`${prefix}-state`} autoComplete="address-level1" {...form.register(`${prefix}.state`)} />
      </Field>
      <Field label="PIN Code" htmlFor={`${prefix}-pin`} error={err(`${prefix}.postalCode`)}>
        <Input id={`${prefix}-pin`} autoComplete="postal-code" {...form.register(`${prefix}.postalCode`)} />
      </Field>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="min-w-0 space-y-4" aria-busy={form.formState.isSubmitting} data-sync-dirty={dirty || conflicted} noValidate>
      <fieldset disabled={form.formState.isSubmitting} className="min-w-0 space-y-5">
      <section className="min-w-0 space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Building2 className="size-4 text-steel" aria-hidden="true" /> Company Details</h3>
      <div className="grid min-w-0 gap-3.5 sm:grid-cols-2">
        <Field label="Legal Company Name" htmlFor="legalName" required error={err("legalName")}>
          <Input id="legalName" autoComplete="organization" {...form.register("legalName")} />
        </Field>
        <Field label="Display Name" htmlFor="displayName" required error={err("displayName")}>
          <Input id="displayName" {...form.register("displayName")} />
        </Field>
      </div>
      <div className={gridClass}>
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
      </section>
      <section className={sectionClass}>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Share2 className="size-4 text-steel" aria-hidden="true" /> Social Media Links</h3>
        <div className="grid min-w-0 gap-3.5 sm:grid-cols-2">
          {SOCIAL_PLATFORMS.map(({ key, label, placeholder }) => {
            const path = `socialLinks.${key}` as const;
            const saved = normalizeSocialLink(key, initial.socialLinks?.[key] ?? "");
            return (
              <Field key={key} label={label} htmlFor={`social-${key}`} error={err(path)}>
                <Input id={`social-${key}`} inputMode="url" placeholder={placeholder} maxLength={2048} spellCheck={false} autoCapitalize="none" {...form.register(path)} />
                {companyId && saved ? (
                  <a href={saved} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1.5 break-all text-xs text-steel underline underline-offset-2">
                    Open {label} <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : null}
              </Field>
            );
          })}
        </div>
      </section>
      <section className={sectionClass}>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><MapPin className="size-4 text-steel" aria-hidden="true" /> Company Address</h3>
        {addr("address")}
      </section>
      <section className={sectionClass}>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><UserRound className="size-4 text-steel" aria-hidden="true" /> Primary Contact</h3>
        <div className={gridClass}>
          <Field label="Name" htmlFor="c-name" required error={err("contact.name")}>
            <Input id="c-name" autoComplete="name" {...form.register("contact.name")} />
          </Field>
          <Field label="Designation" htmlFor="c-des" error={err("contact.designation")}>
            <Input id="c-des" autoComplete="organization-title" {...form.register("contact.designation")} />
          </Field>
          <Field label="Mobile Number" htmlFor="c-phone" required error={err("contact.phone")}>
            <Input id="c-phone" type="tel" autoComplete="tel" {...form.register("contact.phone")} />
          </Field>
          <Field label="Email" htmlFor="c-email" required error={err("contact.email")}>
            <Input id="c-email" type="email" autoComplete="email" {...form.register("contact.email")} />
          </Field>
        </div>
      </section>
      <div className="rounded-[3px] border border-line bg-mist/40 p-3">
        <Checkbox id="billingSame" label="Billing address same as company address" {...form.register("billingSameAsAddress")} />
      </div>
      {!sameBilling ? (
        <section className={sectionClass}>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><MapPin className="size-4 text-steel" aria-hidden="true" /> Billing Address</h3>
          {addr("billingAddress")}
        </section>
      ) : null}
      </fieldset>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        {conflicted ? <Button type="button" variant="outline" onClick={loadLatestVersion}>Load latest version</Button> : null}
        <Button type="submit" className={actionClass} disabled={form.formState.isSubmitting || conflicted} aria-busy={form.formState.isSubmitting}>
          <SaveIcon busy={form.formState.isSubmitting} />
          {form.formState.isSubmitting ? "Saving…" : "Save Profile"}
        </Button>
      </div>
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
  const saving = React.useRef(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const versionRef = React.useRef(version ?? 0);
  const applied = React.useRef(version ?? 0);
  const dirtyRef = React.useRef(false);
  const [dirty, setDirty] = React.useState(false);
  const [conflicted, setConflicted] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || conflicted) return;
      const incoming = version ?? 0;
      const decision = snapshotDecision({ currentVersion: versionRef.current, incomingVersion: incoming, changed: incoming !== applied.current, dirty: dirtyRef.current, busy: saving.current });
      if (decision === "conflict") { setConflicted(true); setMsg({ tone: "bad", text: RECORD_CONFLICT_MESSAGE }); }
      if (decision === "adopt") { versionRef.current = incoming; applied.current = incoming; formRef.current?.reset(); }
    });
    return () => { cancelled = true; };
  }, [version, initial, busy, conflicted]);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (readOnly || saving.current || conflicted) return;
    const fd = new FormData(e.currentTarget);
    if (versionRef.current && !window.confirm("Forms that depend on the stall will be flagged for review. Continue?")) return;
    saving.current = true;
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      const res = await saveStallAction({
        stallNumber: String(fd.get("stallNumber") ?? ""),
        hall: String(fd.get("hall") ?? ""),
        zone: initial.zone,
        areaSqm: String(fd.get("areaSqm") ?? ""),
        scheme: String(fd.get("scheme") ?? "") as never,
        companyId,
        expectedVersion: versionRef.current,
      });
      if (res.ok) {
        versionRef.current = res.data.version;
        dirtyRef.current = false;
        setDirty(false);
        setMsg({ tone: "ok", text: res.message ?? "Saved." });
        publishPortalChange();
        router.refresh();
      } else {
        setErrors(Object.fromEntries((res.fieldErrors ?? []).map((f) => [f.path, f.message])));
        if (res.code === "conflict") setConflicted(true);
        setMsg({ tone: "bad", text: res.code === "conflict" ? RECORD_CONFLICT_MESSAGE : res.error });
      }
    } catch {
      setMsg({ tone: "bad", text: REQUEST_UNCERTAIN_MESSAGE });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const roCls = readOnly ? "border-transparent bg-mist font-semibold text-ink disabled:bg-mist disabled:text-ink" : "";
  return (
    <form ref={formRef} onChange={() => { dirtyRef.current = true; setDirty(true); }} onSubmit={onSubmit} className="min-w-0 space-y-4" aria-busy={busy} data-sync-dirty={dirty || conflicted} noValidate>
      <fieldset disabled={readOnly || busy} className={gridClass}>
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
       
      </fieldset>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      {conflicted ? <Button type="button" variant="outline" onClick={loadLatestVersion}>Load latest version</Button> : null}
      {!readOnly ? (
        <div className="flex justify-end border-t border-line pt-3">
          <Button type="submit" disabled={busy || conflicted} aria-busy={busy} className={actionClass}>
            <SaveIcon busy={busy} />
            {busy ? "Saving…" : "Save Stall Details"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function useToggle() {
  const router = useRouter();
  const [msg, setMsg] = React.useState<Msg>(null);
  const [busy, setBusy] = React.useState(false);
  const running = React.useRef(false);
  const run = async (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fn();
      setMsg(res.ok ? { tone: "ok", text: res.message ?? "Saved." } : { tone: "bad", text: res.error ?? "Unable to save preference." });
      if (res.ok) publishPortalChange();
      router.refresh();
    } catch {
      setMsg({ tone: "bad", text: "Unable to update preference. Check your connection and try again." });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { msg, busy, run };
}

/** Publication consent for directory and marketing assets (exhibitor only). */
export function MarketingConsent({ consent, since }: { consent: boolean; since: string | null }) {
  const { msg, busy, run } = useToggle();
  return (
    <div className="min-w-0 space-y-3 text-sm" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-line bg-mist/40 p-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <ShieldCheck className="size-4 shrink-0 text-steel" aria-hidden="true" />
          {consent ? (
            <>
              <Badge tone="ok">Consent given</Badge>
              {since ? <span className="text-steel"> · {new Date(since).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</span> : null}
            </>
          ) : (
            <Badge tone="neutral">Consent not given</Badge>
          )}
        </div>
        <Button type="button" className="h-auto min-h-9 max-w-full whitespace-normal px-3 py-2 text-xs leading-snug" variant={consent ? "outline" : "primary"} size="sm" disabled={busy} onClick={() => void run(() => setConsentAction(!consent))}>
          {busy ? <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" /> : null}
          {busy ? "Updating…" : consent ? "Withdraw Consent" : "Give Consent"}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-steel">I consent to the organizers publishing our directory entry and marketing assets in exhibition promotions.</p>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
    </div>
  );
}

/** Opt-out of marketing messages; operational messages are unaffected. */
export function CommunicationPreference({ optOut }: { optOut: boolean }) {
  const { msg, busy, run } = useToggle();
  return (
    <div className="min-w-0 space-y-3 text-sm" aria-busy={busy}>
      <div className="rounded-[3px] border border-line bg-mist/40 p-3">
      <Checkbox id="marketing-messages" label="Receive promotional messages from the organizers" checked={!optOut} disabled={busy} onChange={(e) => void run(() => setOptOutAction(!e.target.checked))} />
      <p className="mt-2 text-xs leading-relaxed text-steel">Operational messages are unaffected by this preference.</p>
      {busy ? <p role="status" className="mt-2 text-xs text-steel">Updating preference…</p> : null}
      </div>
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
    </div>
  );
}
