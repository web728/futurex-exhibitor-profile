"use client";

import * as React from "react";
import Link from "next/link";
import { useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { Check, Plus, Trash, LoaderCircle, FileImage } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { ModuleFrame, errorAt, type FrameView } from "./module-frame";
import { AssetUpload, uploadFile, type AssetInfo } from "./asset-upload";
import { ASSET_RULES, DIMENSION_UNITS, MAX_PRODUCT_PHOTOS, REPRESENTATION_LABELS, REPRESENTATION_TYPES, UNLOADING_METHODS, WEIGHT_UNITS } from "@/lib/constants";
import { wordCount } from "@/lib/text";
import { needsTechnicalReview } from "@/lib/calc";
import type { CatalogueData, DesignData, MachineryData, MachineryItem } from "@/lib/schemas";

type Mode = "exhibitor" | "admin";

function WordCounter({ text, max = 50, id }: { text: string; max?: number; id: string }) {
  const n = wordCount(text);
  return (
    <p id={id} className={n > max ? "text-xs font-bold text-bad" : "text-xs text-steel"} aria-live="polite">
      {n} / {max} words
    </p>
  );
}

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3 id={id} className="border-b border-line pb-2.5 text-sm font-semibold leading-snug text-ink">
      {children}
    </h3>
  );
}

// ---------------------------------------------------------------------------
// Directory and Marketing
// ---------------------------------------------------------------------------
export function CatalogueForm({
  view,
  mode,
  assets,
  profile,
}: {
  view: FrameView<CatalogueData>;
  mode: Mode;
  assets: Record<string, AssetInfo>;
  profile: { name: string; address: string; contact: string; website: string };
}) {
  return (
    <ModuleFrame view={view} mode={mode}>
      {(form, { disabled }) => <CatalogueFields form={form} disabled={disabled} assets={assets} profile={profile} companyId={mode === "admin" ? view.companyId : null} mode={mode} />}
    </ModuleFrame>
  );
}

function CatalogueFields({
  form,
  disabled,
  assets,
  profile,
  companyId,
  mode,
}: {
  form: UseFormReturn<CatalogueData>;
  disabled: boolean;
  assets: Record<string, AssetInfo>;
  profile: { name: string; address: string; contact: string; website: string };
  companyId: string | null;
  mode: Mode;
}) {
  const v = useWatch({ control: form.control }) as CatalogueData;
  const [known, setKnown] = React.useState<Record<string, AssetInfo>>(assets);
  const [photoErr, setPhotoErr] = React.useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = React.useState(false);
  const photoLock = React.useRef(false);
  const [photoProgress, setPhotoProgress] = React.useState(0);
  const setAsset = (field: "logoAssetId" | "brochureAssetId" | "videoAssetId") => (id: string | null, info: AssetInfo | null) => {
    if (info) setKnown((k) => ({ ...k, [info.id]: info }));
    form.setValue(field, id, { shouldDirty: true });
  };
  const photos = v.productPhotoAssetIds ?? [];
  const representing = v.representation === "agent" || v.representation === "indian_office";

  async function addPhotos(files: File[]) {
    if (!files.length || disabled || photoLock.current) return;
    setPhotoErr(null);
    const current = form.getValues("productPhotoAssetIds") ?? [];
    const room = Math.max(0, MAX_PRODUCT_PHOTOS - current.length);
    if (files.length > room) {
      setPhotoErr(`You can add ${room} more photo(s).`);
      return;
    }
    photoLock.current = true;
    setPhotoBusy(true);
    setPhotoProgress(0);
    const errors: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        try {
          const asset = await uploadFile("product_photo", file, companyId, (pct) => {
            setPhotoProgress(Math.round((index + pct / 100) / files.length * 100));
          });
          setKnown((known) => ({ ...known, [asset.id]: asset }));
          const latest = form.getValues("productPhotoAssetIds") ?? [];
          form.setValue("productPhotoAssetIds", [...latest, asset.id], { shouldDirty: true });
        } catch (error) {
          errors.push(`${file.name}: ${error instanceof Error ? error.message : "upload failed"}`);
        }
      }
      if (errors.length) setPhotoErr(errors.join("\n"));
    } finally {
      photoLock.current = false;
      setPhotoBusy(false);
      setPhotoProgress(0);
    }
  }

  const checklist = [
    { label: "Representation", done: !!v.representation, required: true },
    ...(representing ? [{ label: "Represented Company", done: !!(v.represented?.companyName && v.represented?.country), required: true }] : []),
    { label: "Products and Services", done: !!v.productsDescription?.trim() && wordCount(v.productsDescription) <= 50, required: true },
    { label: "Products on Display", done: !!v.productsDisplayed?.trim() && wordCount(v.productsDisplayed) <= 50, required: true },
    { label: "Company Logo", done: !!v.logoAssetId, required: true },
    { label: "Brochure", done: !!v.brochureAssetId, required: false },
    { label: "Video", done: !!v.videoAssetId || !!v.videoLink?.trim(), required: false },
    { label: `Product Photos (${photos.length}/${MAX_PRODUCT_PHOTOS})`, done: photos.length > 0, required: false },
    { label: "Target Buyers", done: !!v.targetBuyers?.trim(), required: false },
  ];
  const req = checklist.filter((c) => c.required);

  return (
    <div className="grid min-w-0 gap-5 2xl:grid-cols-[minmax(0,1fr)_250px]">
      <div className="min-w-0 space-y-5">
        <section aria-labelledby="dir-profile" className="min-w-0 space-y-2 rounded-[4px] border border-line bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <SectionTitle id="dir-profile">Company Information</SectionTitle>
            {mode === "exhibitor" ? (
              <Link href="/portal/profile" className="text-xs font-semibold underline">
                Edit
              </Link>
            ) : null}
          </div>
          <div className="border-l-4 border-hazard bg-mist/50 px-4 py-3 text-sm">
            <p className="font-semibold">{profile.name}</p>
            <p>{profile.address}</p>
            <p>{profile.contact}</p>
            {profile.website ? <p>{profile.website}</p> : null}
          </div>
        </section>

        <section aria-labelledby="dir-rep" className="min-w-0 space-y-3 rounded-[4px] border border-line bg-white p-4">
          <SectionTitle id="dir-rep">Representation</SectionTitle>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">Representation</legend>
            {REPRESENTATION_TYPES.map((t) => (
              <label key={t} className="flex min-w-0 items-center gap-2.5 rounded-[3px] border border-line px-3 py-2.5 text-sm has-[:checked]:border-hazard has-[:checked]:bg-hazard-soft/50">
                <input type="radio" value={t} className="accent-ink" {...form.register("representation")} />
                {REPRESENTATION_LABELS[t]}
              </label>
            ))}
          </fieldset>
          {errorAt(form, "representation") ? <p className="text-xs font-semibold text-bad">{errorAt(form, "representation")}</p> : null}
          {representing ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Represented Company" htmlFor="rep-co" required error={errorAt(form, "represented.companyName")}>
                <Input id="rep-co" {...form.register("represented.companyName")} />
              </Field>
              <Field label="Country" htmlFor="rep-country" required error={errorAt(form, "represented.country")}>
                <Input id="rep-country" {...form.register("represented.country")} />
              </Field>
              <Field label="Address" htmlFor="rep-addr" className="sm:col-span-2">
                <Input id="rep-addr" {...form.register("represented.address")} />
              </Field>
              <Field label="Contact Person" htmlFor="rep-contact">
                <Input id="rep-contact" {...form.register("represented.contactName")} />
              </Field>
              <Field label="Phone" htmlFor="rep-phone" error={errorAt(form, "represented.phone")}>
                <Input id="rep-phone" type="tel" {...form.register("represented.phone")} />
              </Field>
              <Field label="Email" htmlFor="rep-email" error={errorAt(form, "represented.email")}>
                <Input id="rep-email" type="email" {...form.register("represented.email")} />
              </Field>
              <Field label="Website" htmlFor="rep-web">
                <Input id="rep-web" {...form.register("represented.website")} />
              </Field>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="dir-products" className="min-w-0 space-y-4 rounded-[4px] border border-line bg-white p-4">
          <SectionTitle id="dir-products">Products and Services</SectionTitle>
          <Field label="Company Description" htmlFor="desc" required error={errorAt(form, "productsDescription")}>
            <Textarea id="desc" rows={4} aria-describedby="desc-count" {...form.register("productsDescription")} />
            <WordCounter id="desc-count" text={v.productsDescription ?? ""} />
          </Field>
          <Field label="Products on Display" htmlFor="displayed" required error={errorAt(form, "productsDisplayed")}>
            <Textarea id="displayed" rows={3} aria-describedby="displayed-count" {...form.register("productsDisplayed")} />
            <WordCounter id="displayed-count" text={v.productsDisplayed ?? ""} />
          </Field>
          <Field label="Target Buyers" htmlFor="buyers" error={errorAt(form, "targetBuyers")}>
            <Textarea id="buyers" rows={2} placeholder="e.g. Mine operators, EPC contractors, OEM procurement teams" {...form.register("targetBuyers")} />
          </Field>
        </section>

        <section aria-labelledby="dir-assets" className="min-w-0 space-y-4 rounded-[4px] border border-line bg-white p-4">
          <SectionTitle id="dir-assets">Marketing Assets</SectionTitle>
          <AssetUpload id="logo" kind="logo" accept="image/png,image/jpeg" label="Company Logo" required hint={ASSET_RULES.logo.label} value={v.logoAssetId} info={v.logoAssetId ? known[v.logoAssetId] : null} onChange={setAsset("logoAssetId")} disabled={disabled} companyId={companyId} error={errorAt(form, "logoAssetId")} />
          <AssetUpload id="brochure" kind="brochure" accept="application/pdf" label="Brochure" hint={ASSET_RULES.brochure.label} value={v.brochureAssetId} info={v.brochureAssetId ? known[v.brochureAssetId] : null} onChange={setAsset("brochureAssetId")} disabled={disabled} companyId={companyId} />
          <AssetUpload id="video" kind="video" accept="video/mp4" label="Video" hint={ASSET_RULES.video.label} value={v.videoAssetId} info={v.videoAssetId ? known[v.videoAssetId] : null} onChange={setAsset("videoAssetId")} disabled={disabled} companyId={companyId} />
          <Field label="Video Link" htmlFor="video-link" error={errorAt(form, "videoLink")}>
            <Input id="video-link" type="url" inputMode="url" placeholder="https://" {...form.register("videoLink")} />
          </Field>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">Product Photos</p>
            {photos.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {photos.map((id, i) => (
                  <li key={id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-[3px] border border-line bg-mist/30 px-3 py-2 text-xs">
                    <FileImage className="size-4 shrink-0 text-steel" aria-hidden="true" /><span className="min-w-0 flex-1 break-all">{known[id]?.name ?? `Photo ${i + 1}`}</span>
                    <a className="underline" href={`/api/assets/${id}?inline=1`} target="_blank" rel="noopener noreferrer">
                      View
                    </a>
                    {!disabled ? (
                      <Button type="button" variant="ghost" size="sm" disabled={photoBusy} aria-label={`Remove photo ${i + 1}`} onClick={() => { if (!photoLock.current) form.setValue("productPhotoAssetIds", (form.getValues("productPhotoAssetIds") ?? []).filter((p) => p !== id), { shouldDirty: true }); }}>
                        <Trash aria-hidden />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {!disabled && (photoBusy || photos.length < MAX_PRODUCT_PHOTOS) ? (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-[3px] border border-line bg-white px-3 py-2 text-xs font-semibold hover:bg-mist">
                {photoBusy ? <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />} {photoBusy ? `Uploading ${photoProgress}%` : "Add Photos"}
                <input type="file" accept="image/png,image/jpeg" multiple className="sr-only" onChange={(e) => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ""; void addPhotos(files); }} disabled={photoBusy} />
              </label>
            ) : null}
            <p className="text-xs text-steel">Up to {MAX_PRODUCT_PHOTOS} · {ASSET_RULES.product_photo.label} each</p>
            {photoErr ? (
              <p role="alert" className="whitespace-pre-line break-words text-xs font-semibold text-bad">
                {photoErr}
              </p>
            ) : null}
          </div>
        </section>
      </div>

      <aside className="h-fit min-w-0 overflow-hidden rounded-[4px] border border-line bg-white 2xl:sticky 2xl:top-20" aria-label="Completion">
        <p className="border-b border-line bg-mist/40 px-4 py-3 text-sm font-semibold">
          Required {req.filter((r) => r.done).length}/{req.length}
        </p>
        <ul className="divide-y divide-line text-sm">
          {checklist.map((c) => (
            <li key={c.label} className="flex min-w-0 items-center gap-2 px-3 py-2.5 text-xs">
              <Check className={c.done ? "size-4 text-ok" : "size-4 text-line"} aria-hidden />
              <span className="min-w-0 flex-1 break-words">{c.label}</span>
              {c.required && !c.done ? <Badge tone="warn">Required</Badge> : null}
              <span className="sr-only">{c.done ? "complete" : "incomplete"}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stall Design and Fabricator Registration
// ---------------------------------------------------------------------------
export function DesignForm({
  view,
  mode,
  assets,
  terms,
  scheme,
  indoorMaxHeightFeet,
  depositText,
  profileSummary,
}: {
  view: FrameView<DesignData>;
  mode: Mode;
  assets: Record<string, AssetInfo>;
  terms: { version: string; title: string; body: string };
  scheme: string;
  indoorMaxHeightFeet: number;
  depositText: string;
  profileSummary: string;
}) {
  return (
    <ModuleFrame view={view} mode={mode} submitLabel="Submit for Approval">
      {(form, { disabled }) => (
        <DesignFields form={form} disabled={disabled} assets={assets} terms={terms} scheme={scheme} indoorMaxHeightFeet={indoorMaxHeightFeet} depositText={depositText} profileSummary={profileSummary} companyId={mode === "admin" ? view.companyId : null} admin={mode === "admin"} />
      )}
    </ModuleFrame>
  );
}

function DesignFields({
  form,
  disabled,
  assets,
  terms,
  scheme,
  indoorMaxHeightFeet,
  depositText,
  profileSummary,
  companyId,
  admin,
}: {
  form: UseFormReturn<DesignData>;
  disabled: boolean;
  assets: Record<string, AssetInfo>;
  terms: { version: string; title: string; body: string };
  scheme: string;
  indoorMaxHeightFeet: number;
  depositText: string;
  profileSummary: string;
  companyId: string | null;
  admin: boolean;
}) {
  const v = useWatch({ control: form.control }) as DesignData;
  const [known, setKnown] = React.useState(assets);
  const indoor = scheme === "indoor_bare";
  return (
    <div className="min-w-0 space-y-5">
      <Alert tone="info" title="Refundable Security Deposit">
        <p><strong>{depositText} per stall.</strong> Payable directly to the organizer before stall possession.</p>
        <p className="mt-2"><strong>{v.fabricatorType === "self" ? "Self fabrication: your company is responsible for the deposit." : "External fabrication: the appointed fabricator pays the deposit, not the exhibitor."}</strong></p>
        <p className="mt-2">The responsible fabricator submits the demand draft directly to the organizer. The deposit is refundable to the payer after timely completion and compliance with the organizer’s rules. If the fabricator fails to meet these conditions, deductions or forfeiture may apply under the event rules.</p>
      </Alert>
      <section className="min-w-0 space-y-3 rounded-[4px] border border-line bg-white p-4" aria-labelledby="fab-h">
        <SectionTitle id="fab-h">Fabricator</SectionTitle>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Fabricator</legend>
          <label className="flex min-w-0 items-center gap-2.5 rounded-[3px] border border-line px-3 py-2.5 text-sm has-[:checked]:border-hazard has-[:checked]:bg-hazard-soft/50">
            <input type="radio" value="self" className="accent-ink" {...form.register("fabricatorType")} /> Self
          </label>
          <label className="flex min-w-0 items-center gap-2.5 rounded-[3px] border border-line px-3 py-2.5 text-sm has-[:checked]:border-hazard has-[:checked]:bg-hazard-soft/50">
            <input type="radio" value="external" className="accent-ink" {...form.register("fabricatorType")} /> External Fabricator
          </label>
        </fieldset>
        {errorAt(form, "fabricatorType") ? <p className="text-xs font-semibold text-bad">{errorAt(form, "fabricatorType")}</p> : null}
        {v.fabricatorType === "self" ? <p className="border-l-4 border-hazard bg-mist/50 px-4 py-2 text-sm">{profileSummary}</p> : null}
        {v.fabricatorType === "external" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fabricator Company" htmlFor="fab-co" required error={errorAt(form, "fabricator.companyName")}>
              <Input id="fab-co" {...form.register("fabricator.companyName")} />
            </Field>
            <Field label="Contact Person" htmlFor="fab-contact" required error={errorAt(form, "fabricator.contactName")}>
              <Input id="fab-contact" {...form.register("fabricator.contactName")} />
            </Field>
            <Field label="Phone" htmlFor="fab-phone" required error={errorAt(form, "fabricator.phone")}>
              <Input id="fab-phone" type="tel" {...form.register("fabricator.phone")} />
            </Field>
            <Field label="Email" htmlFor="fab-email" required error={errorAt(form, "fabricator.email")}>
              <Input id="fab-email" type="email" {...form.register("fabricator.email")} />
            </Field>
            <Field label="Address" htmlFor="fab-addr" required className="sm:col-span-2" error={errorAt(form, "fabricator.address")}>
              <Input id="fab-addr" {...form.register("fabricator.address")} />
            </Field>
          </div>
        ) : null}
      </section>

      <section className="min-w-0 space-y-4 rounded-[4px] border border-line bg-white p-4" aria-labelledby="des-h">
        <SectionTitle id="des-h">Stall Design</SectionTitle>
        <AssetUpload
          id="design-pdf"
          kind="design_pdf"
          accept="application/pdf"
          label="Design Drawing (Plan, Elevation and Perspective)"
          required
          hint={ASSET_RULES.design_pdf.label}
          value={v.designPdfAssetId}
          info={v.designPdfAssetId ? known[v.designPdfAssetId] : null}
          onChange={(id, info) => {
            if (info) setKnown((k) => ({ ...k, [info.id]: info }));
            form.setValue("designPdfAssetId", id, { shouldDirty: true });
          }}
          disabled={disabled}
          companyId={companyId}
          error={errorAt(form, "designPdfAssetId")}
        />
        <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
          <Field label="Maximum Height (ft)" htmlFor="height" required hint={indoor ? `Maximum ${indoorMaxHeightFeet} ft` : "Subject to organizer approval"} error={errorAt(form, "heightFeet")}>
            <Input id="height" inputMode="decimal" {...form.register("heightFeet")} />
          </Field>
          <Field label="Notes" htmlFor="notes">
            <Textarea id="notes" rows={2} {...form.register("notes")} />
          </Field>
        </div>
      </section>

      <section className="min-w-0 space-y-3 rounded-[4px] border border-line bg-white p-4" aria-labelledby="decl-h">
        <SectionTitle id="decl-h">{terms.title}</SectionTitle>
        <div className="max-h-72 overflow-y-auto overscroll-contain whitespace-pre-line break-words rounded-[3px] border border-line bg-mist/40 px-4 py-3 text-sm leading-relaxed" tabIndex={0} aria-label="Declaration text">
          {terms.body}
        </div>
        {admin ? (
          <p className="text-sm text-steel">Accepted by the exhibitor at submission.</p>
        ) : (
          <Checkbox
            id="decl"
            label="I accept this declaration on behalf of our company and our fabricator."
            checked={!!v.declarationAccepted}
            onChange={(e) => {
              form.setValue("declarationAccepted", e.target.checked, { shouldDirty: true });
              form.setValue("declarationTermsVersion", e.target.checked ? terms.version : "", { shouldDirty: true });
            }}
          />
        )}
        {errorAt(form, "declarationAccepted") ? <p className="text-xs font-semibold text-bad">{errorAt(form, "declarationAccepted")}</p> : null}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Machinery & Equipment
// ---------------------------------------------------------------------------
const EMPTY_ITEM: MachineryItem = {
  name: "",
  type: "",
  quantity: "1",
  length: "",
  width: "",
  height: "",
  dimensionUnit: "m",
  weight: "",
  weightUnit: "kg",
  placement: "indoor",
  arrivalDate: "",
  arrivalTime: "",
  unloading: "none",
  handlingDetails: "",
  transport: "",
  remarks: "",
};

const UNLOADING_LABELS: Record<(typeof UNLOADING_METHODS)[number], string> = { crane: "Crane", forklift: "Forklift", other: "Other", none: "Not Required" };

export function MachineryForm({ view, mode }: { view: FrameView<MachineryData>; mode: Mode }) {
  return (
    <ModuleFrame view={view} mode={mode} notRequiredLabel="Not Required">
      {(form, { disabled }) => <MachineryFields form={form} disabled={disabled} />}
    </ModuleFrame>
  );
}

function MachineryFields({ form, disabled }: { form: UseFormReturn<MachineryData>; disabled: boolean }) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
  const items = (useWatch({ control: form.control, name: "items" }) ?? []) as MachineryItem[];
  return (
    <div className="space-y-4">
      <p className="text-sm text-steel">All machinery must comply with venue safety regulations. The organizers may stop any activity considered unsafe.</p>
      {errorAt(form, "items") ? <p className="text-sm font-semibold text-bad">{errorAt(form, "items")}</p> : null}
      {fields.map((f, i) => {
        const it = items[i] ?? EMPTY_ITEM;
        const review = needsTechnicalReview({ placement: it.placement, height: Number(it.height) || null, dimensionUnit: it.dimensionUnit });
        const p = `items.${i}` as const;
        return (
          <fieldset key={f.id} disabled={disabled} className="min-w-0 space-y-4 rounded-[4px] border border-line bg-white p-4">
            <legend className="rounded-[3px] border border-line bg-mist px-3 py-1 text-xs font-semibold">Equipment {i + 1}</legend>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <Field label="Name / Model" htmlFor={`m${i}-name`} required error={errorAt(form, `${p}.name`)}>
                <Input id={`m${i}-name`} {...form.register(`${p}.name`)} />
              </Field>
              <Field label="Type" htmlFor={`m${i}-type`}>
                <Input id={`m${i}-type`} placeholder="e.g. Excavator" {...form.register(`${p}.type`)} />
              </Field>
              <Field label="Quantity" htmlFor={`m${i}-qty`} required error={errorAt(form, `${p}.quantity`)}>
                <Input id={`m${i}-qty`} inputMode="numeric" {...form.register(`${p}.quantity`)} />
              </Field>
              <Field label="Placement" htmlFor={`m${i}-place`}>
                <Select id={`m${i}-place`} {...form.register(`${p}.placement`)}>
                  <option value="indoor">Indoor</option>
                  <option value="outdoor">Outdoor</option>
                </Select>
              </Field>
            </div>
            <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
              {(["length", "width", "height"] as const).map((d) => (
                <Field key={d} label={d[0].toUpperCase() + d.slice(1)} htmlFor={`m${i}-${d}`} required error={errorAt(form, `${p}.${d}`)}>
                  <Input id={`m${i}-${d}`} inputMode="decimal" {...form.register(`${p}.${d}`)} />
                </Field>
              ))}
              <Field label="Unit" htmlFor={`m${i}-du`}>
                <Select id={`m${i}-du`} {...form.register(`${p}.dimensionUnit`)}>
                  {DIMENSION_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Weight" htmlFor={`m${i}-w`} required error={errorAt(form, `${p}.weight`)}>
                <Input id={`m${i}-w`} inputMode="decimal" {...form.register(`${p}.weight`)} />
              </Field>
              <Field label="Unit" htmlFor={`m${i}-wu`}>
                <Select id={`m${i}-wu`} {...form.register(`${p}.weightUnit`)}>
                  {WEIGHT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u === "t" ? "tonnes" : u}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {review ? <Alert tone="warn">Indoor items taller than 3 m require organizer technical review.</Alert> : null}
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <Field label="Expected Arrival Date" htmlFor={`m${i}-ad`} required error={errorAt(form, `${p}.arrivalDate`)}>
                <Input id={`m${i}-ad`} type="date" {...form.register(`${p}.arrivalDate`)} />
              </Field>
              <Field label="Expected Arrival Time" htmlFor={`m${i}-at`} error={errorAt(form, `${p}.arrivalTime`)}>
                <Input id={`m${i}-at`} type="time" {...form.register(`${p}.arrivalTime`)} />
              </Field>
              <Field label="Unloading" htmlFor={`m${i}-unl`}>
                <Select id={`m${i}-unl`} {...form.register(`${p}.unloading`)}>
                  {UNLOADING_METHODS.map((u) => (
                    <option key={u} value={u}>
                      {UNLOADING_LABELS[u]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Handling Details" htmlFor={`m${i}-hd`} required={it.unloading === "other"} error={errorAt(form, `${p}.handlingDetails`)}>
                <Input id={`m${i}-hd`} placeholder="e.g. 25 t crane" {...form.register(`${p}.handlingDetails`)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Transport Details" htmlFor={`m${i}-tr`}>
                <Input id={`m${i}-tr`} placeholder="e.g. Low-bed trailer" {...form.register(`${p}.transport`)} />
              </Field>
              <Field label="Remarks" htmlFor={`m${i}-rem`}>
                <Input id={`m${i}-rem`} {...form.register(`${p}.remarks`)} />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" disabled={disabled} className="text-bad hover:bg-bad-soft hover:text-bad" onClick={() => remove(i)}>
                <Trash aria-hidden /> Remove
              </Button>
            </div>
          </fieldset>
        );
      })}
      <Button type="button" variant="outline" disabled={disabled} className="h-auto min-h-10 max-w-full whitespace-normal py-2" onClick={() => append({ ...EMPTY_ITEM })}>
        <Plus aria-hidden /> Add Machinery or Equipment
      </Button>
    </div>
  );
}
