
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Save,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { listCatalogue } from "@/server/services/config";

import {
  moveCatalogueItemAction,
  saveCatalogueItemAction,
} from "@/app/actions/admin";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { CatalogueImageControl } from "@/components/admin/catalogue-image";

import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  Field,
  Input,
  PageHeader,
  buttonVariants,
} from "@/components/ui";

import { paiseToFixed } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Furniture Catalogue",
};

export const dynamic = "force-dynamic";

const actionClass =
  "h-auto min-h-9 max-w-full whitespace-normal px-3 py-2 text-xs leading-snug";

export default async function CatalogueSettings() {
  const actor = await requireAdminPage();

  const items = await listCatalogue(actor.eventId);

  const ro = actor.role !== "super_admin";

  const enabledCount = items.filter(
    (item) => item.enabled,
  ).length;

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={
          <Link
            href="/admin/settings"
            className="underline decoration-ink/30 underline-offset-4"
          >
            Settings
          </Link>
        }
        title="Furniture Catalogue"
        description="Manage furniture names, unit prices, images and ordering availability. All prices exclude GST."
        actions={
          <Link
            href="/admin/settings"
            className={cn(
              buttonVariants({
                variant: "outline",
              }),
              "w-full sm:w-auto",
            )}
          >
            <ArrowLeft
              className="size-4 shrink-0"
              aria-hidden="true"
            />

            Back to Settings
          </Link>
        }
      />

      <div className="space-y-5 sm:space-y-6">
        {/* Permissions and catalogue information */}
        {ro ? (
          <Alert tone="info" title="Read Only">
            Only the super admin can modify
            catalogue items.
          </Alert>
        ) : null}

        <Alert
          tone="warn"
          title="Representative Images"
        >
          Replace default illustrations with
          licensed product photos when available.
          Disabling an item hides it from new orders;
          previously submitted orders retain their
          original snapshots.
        </Alert>

        {/* Catalogue summary */}
        <Card>
          <CardBody>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold">
                  Catalogue Items
                </h2>

                <p className="mt-1 text-xs leading-relaxed text-steel">
                  Items are displayed in their
                  configured ordering sequence.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge tone="neutral">
                  {items.length} Total
                </Badge>

                <Badge tone="ok">
                  {enabledCount} Available
                </Badge>

                <Badge tone="neutral">
                  {items.length - enabledCount} Disabled
                </Badge>
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Existing catalogue items */}
        {items.length ? (
          <ol className="space-y-4">
            {items.map((item, index) => {
              const itemId = item._id.toString();

              return (
                <li key={itemId} className="min-w-0">
                  <Card>
                    <CardHeader
                      title={
                        <span className="flex flex-wrap items-center gap-2.5">
                          <span className="tabular text-xs font-semibold text-steel">
                            #{String(index + 1).padStart(2, "0")}
                          </span>

                          <span className="break-words">
                            {item.name}
                          </span>
                        </span>
                      }
                      actions={
                        <Badge
                          tone={
                            item.enabled
                              ? "ok"
                              : "warn"
                          }
                        >
                          {item.enabled
                            ? "Available"
                            : "Disabled"}
                        </Badge>
                      }
                    />

                    <CardBody>
                      <div
                        className={cn(
                          "grid min-w-0 items-start gap-5",
                          "lg:grid-cols-[160px_minmax(0,1fr)]",
                          "xl:gap-6",
                        )}
                      >
                        {/* Image and image controls */}
                        <div className="min-w-0 space-y-3">
                          <div
                            className={cn(
                              "relative aspect-square",
                              "w-full max-w-40",
                              "overflow-hidden rounded-[3px]",
                              "border border-line bg-mist/50",
                            )}
                          >
                            <Image
                              src={
                                item.imageAssetId
                                  ? `/api/assets/${item.imageAssetId}?inline=1`
                                  : item.defaultImage ||
                                    "/furniture/generic.svg"
                              }
                              alt={item.name}
                              fill
                              sizes="160px"
                              loading="lazy"
                              unoptimized
                              className="object-contain p-2"
                            />
                          </div>

                          {item.imageCredit ? (
                            <p className="break-words text-[11px] leading-relaxed text-steel">
                              {item.imageCredit}
                            </p>
                          ) : null}

                          <CatalogueImageControl
                            itemId={itemId}
                            hasCustom={!!item.imageAssetId}
                            disabled={ro}
                          />
                        </div>

                        {/* Item settings */}
                        <div className="min-w-0 space-y-4">
                          <ActionForm
                            action={saveCatalogueItemAction.bind(
                              null,
                              itemId,
                            )}
                            className="space-y-4"
                          >
                            <fieldset
                              disabled={ro}
                              className="grid min-w-0 items-start gap-4 sm:grid-cols-2"
                            >
                              <Field
                                label="Item Name"
                                htmlFor={`n-${index}`}
                              >
                                <Input
                                  id={`n-${index}`}
                                  name="name"
                                  defaultValue={item.name}
                                />
                              </Field>

                              <Field
                                label="Unit Price (₹, excl. GST)"
                                htmlFor={`p-${index}`}
                              >
                                <Input
                                  id={`p-${index}`}
                                  name="priceINR"
                                  inputMode="decimal"
                                  defaultValue={paiseToFixed(
                                    item.unitPricePaise,
                                  )}
                                />
                              </Field>

                              <Field label="Unit Price (USD, excl. GST)" htmlFor={`usd-${index}`}>
                                <Input id={`usd-${index}`} name="priceUSD" inputMode="decimal" defaultValue={item.unitPriceCents == null ? "" : paiseToFixed(item.unitPriceCents)} placeholder="Not configured" />
                              </Field>
                              <Field
                                label="Description"
                                htmlFor={`d-${index}`}
                                className="sm:col-span-2"
                              >
                                <Input
                                  id={`d-${index}`}
                                  name="description"
                                  defaultValue={item.description}
                                />
                              </Field>

                              <div className="rounded-[3px] border border-line bg-mist/40 p-3 sm:col-span-2">
                                <Checkbox
                                  id={`e-${index}`}
                                  name="enabled"
                                  defaultChecked={item.enabled}
                                  label="Available to Order"
                                />
                              </div>

                              {!ro ? (
                                <div className="border-t border-line pt-4 sm:col-span-2">
                                  <SubmitButton
                                    size="sm"
                                    variant="dark"
                                    className={cn(
                                      actionClass,
                                      "w-full sm:w-auto",
                                    )}
                                  >
                                    <Save
                                      className="size-4 shrink-0"
                                      aria-hidden="true"
                                    />

                                    Save Changes
                                  </SubmitButton>
                                </div>
                              ) : null}
                            </fieldset>
                          </ActionForm>

                          {/* Reordering controls */}
                          {!ro ? (
                            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                              <span className="mr-1 text-xs font-medium text-steel">
                                Display Order
                              </span>

                              <ActionForm
                                action={moveCatalogueItemAction.bind(
                                  null,
                                  itemId,
                                  "up",
                                )}
                                className="min-w-0 space-y-0"
                              >
                                <SubmitButton
                                  size="sm"
                                  variant="outline"
                                  disabled={index === 0}
                                  aria-label={`Move ${item.name} up`}
                                  className={actionClass}
                                >
                                  <ArrowUp
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />

                                  Up
                                </SubmitButton>
                              </ActionForm>

                              <ActionForm
                                action={moveCatalogueItemAction.bind(
                                  null,
                                  itemId,
                                  "down",
                                )}
                                className="min-w-0 space-y-0"
                              >
                                <SubmitButton
                                  size="sm"
                                  variant="outline"
                                  disabled={
                                    index === items.length - 1
                                  }
                                  aria-label={`Move ${item.name} down`}
                                  className={actionClass}
                                >
                                  <ArrowDown
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />

                                  Down
                                </SubmitButton>
                              </ActionForm>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState title="No catalogue items">
            Furniture items will appear here
            once they are added.
          </EmptyState>
        )}

        {/* Add catalogue item */}
        {!ro ? (
          <Card className="border-t-4 border-t-hazard">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Plus
                    className="size-[18px] shrink-0"
                    aria-hidden="true"
                  />

                  Add Item
                </span>
              }
              description="Create a new furniture item for exhibitor orders."
            />

            <CardBody>
              <ActionForm
                action={saveCatalogueItemAction.bind(
                  null,
                  null,
                )}
                resetOnSuccess
                className="space-y-5"
              >
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field
                    label="Item Name"
                    htmlFor="new-name"
                  >
                    <Input
                      id="new-name"
                      name="name"
                      placeholder="Enter item name"
                    />
                  </Field>

                  <Field
                    label="Unit Price (₹, excl. GST)"
                    htmlFor="new-price"
                  >
                    <Input
                      id="new-price"
                      name="priceINR"
                      inputMode="decimal"
                      placeholder="0.00"
                    />
                  </Field>

                  <Field label="Unit Price (USD, excl. GST)" htmlFor="new-usd">
                    <Input id="new-usd" name="priceUSD" inputMode="decimal" placeholder="Not configured" />
                  </Field>
                  <Field
                    label="Description"
                    htmlFor="new-desc"
                    className="sm:col-span-2"
                  >
                    <Input
                      id="new-desc"
                      name="description"
                      placeholder="Short item description"
                    />
                  </Field>
                </div>

                <div className="rounded-[3px] border border-line bg-mist/40 p-3.5">
                  <Checkbox
                    id="new-enabled"
                    name="enabled"
                    defaultChecked
                    label="Available to Order"
                  />
                </div>

                <div className="border-t border-line pt-4">
                  <SubmitButton
                    size="sm"
                    className={cn(
                      actionClass,
                      "w-full sm:w-auto",
                    )}
                  >
                    <Plus
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Add Item
                  </SubmitButton>
                </div>
              </ActionForm>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
