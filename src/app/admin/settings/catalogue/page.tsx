import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { listCatalogue } from "@/server/services/config";
import { moveCatalogueItemAction, saveCatalogueItemAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { CatalogueImageControl } from "@/components/admin/catalogue-image";
import { Alert, Badge, Card, CardBody, CardHeader, Checkbox, Field, Input, PageHeader } from "@/components/ui";
import { paiseToFixed } from "@/lib/money";

export const metadata: Metadata = { title: "Furniture Catalogue" };
export const dynamic = "force-dynamic";

export default async function CatalogueSettings() {
  const actor = await requireAdminPage();
  const items = await listCatalogue(actor.eventId);
  const ro = actor.role !== "super_admin";
  return (
    <>
      <PageHeader eyebrow={<Link href="/admin/settings" className="underline">Settings</Link>} title="Furniture Catalogue" description="Name, unit price and image only. Prices exclude GST. Disabling an item hides it from new orders; submitted orders keep their snapshot." />
      {ro ? <Alert tone="info" className="mb-6">Read only – super admin can edit.</Alert> : null}
      <Alert tone="warn" className="mb-6" title="Representative images">
        Replace default illustrations with licensed product photos when available.
      </Alert>
      <ol className="space-y-3">
        {items.map((it, i) => (
          <li key={it._id.toString()}>
            <Card>
              <CardBody className="grid gap-4 md:grid-cols-[120px_1fr_auto]">
                <div className="space-y-2">
                  <div className="relative h-28 w-28 border border-line bg-mist">
                    <Image src={it.imageAssetId ? `/api/assets/${it.imageAssetId}?inline=1` : it.defaultImage || "/furniture/generic.svg"} alt="" fill className="object-contain p-1" unoptimized />
                  </div>
                  <p className="text-[10px] text-steel">{it.imageCredit}</p>
                  <CatalogueImageControl itemId={it._id.toString()} hasCustom={!!it.imageAssetId} disabled={ro} />
                </div>
                <ActionForm action={saveCatalogueItemAction.bind(null, it._id.toString())}>
                  <fieldset disabled={ro} className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                    <Field label="Name" htmlFor={`n-${i}`}>
                      <Input id={`n-${i}`} name="name" defaultValue={it.name} />
                    </Field>
                    <Field label="Unit Price (₹, excl. GST)" htmlFor={`p-${i}`}>
                      <Input id={`p-${i}`} name="priceINR" defaultValue={paiseToFixed(it.unitPricePaise)} />
                    </Field>
                    <Field label="Description" htmlFor={`d-${i}`} className="sm:col-span-2">
                      <Input id={`d-${i}`} name="description" defaultValue={it.description} />
                    </Field>
                    <Checkbox id={`e-${i}`} name="enabled" defaultChecked={it.enabled} label="Available to Order" />
                    {!ro ? (
                      <div>
                        <SubmitButton size="sm" variant="dark">
                          Save
                        </SubmitButton>
                      </div>
                    ) : null}
                  </fieldset>
                </ActionForm>
                <div className="flex flex-row gap-1 md:flex-col">
                  {!it.enabled ? <Badge tone="warn">Disabled</Badge> : null}
                  {!ro ? (
                    <>
                      <ActionForm action={moveCatalogueItemAction.bind(null, it._id.toString(), "up")} className="space-y-0">
                        <SubmitButton size="sm" variant="ghost" disabled={i === 0} aria-label={`Move ${it.name} up`}>
                          ↑ Up
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action={moveCatalogueItemAction.bind(null, it._id.toString(), "down")} className="space-y-0">
                        <SubmitButton size="sm" variant="ghost" disabled={i === items.length - 1} aria-label={`Move ${it.name} down`}>
                          ↓ Down
                        </SubmitButton>
                      </ActionForm>
                    </>
                  ) : null}
                </div>
              </CardBody>
            </Card>
          </li>
        ))}
      </ol>
      {!ro ? (
        <Card className="mt-6">
          <CardHeader title="Add Item" />
          <CardBody>
            <ActionForm action={saveCatalogueItemAction.bind(null, null)} resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr]">
                <Field label="Name" htmlFor="new-name">
                  <Input id="new-name" name="name" />
                </Field>
                <Field label="Unit Price (₹)" htmlFor="new-price">
                  <Input id="new-price" name="priceINR" />
                </Field>
                <Field label="Description" htmlFor="new-desc">
                  <Input id="new-desc" name="description" />
                </Field>
              </div>
              <Checkbox id="new-enabled" name="enabled" defaultChecked label="Available to Order" />
              <SubmitButton size="sm">Add Item</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
