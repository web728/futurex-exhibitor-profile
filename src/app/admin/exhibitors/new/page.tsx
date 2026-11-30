
import type { Metadata } from "next";
import Link from "next/link";

import {
  UserPlus,
  FileSpreadsheet,
  ArrowLeft,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { createExhibitorAction } from "@/app/actions/admin";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { ImportPanel } from "@/components/admin/import-panel";

import {
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Field,
  Input,
  PageHeader,
  Select,
  buttonVariants,
} from "@/components/ui";

import {
  SCHEMES,
  SCHEME_LABELS,
} from "@/lib/constants";

import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Add Exhibitors",
};

export const dynamic = "force-dynamic";

export default async function NewExhibitorPage() {
  await requireAdminPage();

  return (
    <div className="min-w-0">
      {/* Page header */}
      <PageHeader
        eyebrow="Exhibitors"
        title="Add Exhibitors"
        description="One shared login per company. No self-registration. Exhibitors receive a secure, single-use invitation valid for 72 hours."
        actions={
          <Link
            href="/admin/exhibitors"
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

            Back to Exhibitors
          </Link>
        }
      />

      <div
        className={cn(
          "grid min-w-0 items-start gap-5",
          "sm:gap-6",
          "2xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)]",
        )}
      >
        {/* =========================================
            SINGLE EXHIBITOR
            ========================================= */}

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <UserPlus
                  className="size-[18px] shrink-0 text-steel"
                  aria-hidden="true"
                />

                Single Exhibitor
              </span>
            }
            description="Create an individual exhibitor account."
          />

          <CardBody>
            <ActionForm
              action={createExhibitorAction}
              resetOnSuccess
              className="space-y-5"
            >
              {/* Login details */}
              <Field
                label="Login Email"
                htmlFor="email"
                required
              >
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="name@example.com"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </Field>

              <Field
                label="Company Name"
                htmlFor="companyName"
                hint="Optional — the exhibitor can complete this later."
              >
                <Input
                  id="companyName"
                  name="companyName"
                  placeholder="Enter company name"
                />
              </Field>

              {/* Contact details */}
              <div className="grid min-w-0 gap-4 min-[480px]:grid-cols-2">
                <Field
                  label="Contact Name"
                  htmlFor="contactName"
                >
                  <Input
                    id="contactName"
                    name="contactName"
                    placeholder="Full name"
                  />
                </Field>

                <Field
                  label="Phone"
                  htmlFor="phone"
                >
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    placeholder="Phone number"
                    inputMode="tel"
                  />
                </Field>
              </div>

              {/* Stall details */}
              <fieldset
                className={cn(
                  "min-w-0 rounded-[3px]",
                  "border border-line bg-mist/30",
                  "p-4",
                )}
              >
                <legend className="px-2 text-xs font-bold uppercase tracking-wide text-ink">
                  Stall Details
                </legend>

                <p className="mb-4 text-xs leading-relaxed text-steel">
                  Optional. Complete all stall fields
                  or leave them empty.
                </p>

                <div className="grid min-w-0 gap-4 min-[400px]:grid-cols-2">
                  <Field
                    label="Stall Number"
                    htmlFor="stallNumber"
                  >
                    <Input
                      id="stallNumber"
                      name="stallNumber"
                      placeholder="e.g. A12"
                    />
                  </Field>

                  <Field
                    label="Hall"
                    htmlFor="hall"
                  >
                    <Input
                      id="hall"
                      name="hall"
                      placeholder="e.g. Hall 1"
                    />
                  </Field>

                  <Field
                    label="Area (m²)"
                    htmlFor="areaSqm"
                  >
                    <Input
                      id="areaSqm"
                      name="areaSqm"
                      inputMode="decimal"
                      placeholder="e.g. 18"
                    />
                  </Field>

                  <Field
                    label="Scheme"
                    htmlFor="scheme"
                  >
                    <Select
                      id="scheme"
                      name="scheme"
                      defaultValue=""
                    >
                      <option value="">
                        Select Scheme
                      </option>

                      {SCHEMES.map((scheme) => (
                        <option
                          key={scheme}
                          value={scheme}
                        >
                          {SCHEME_LABELS[scheme]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </fieldset>

              {/* Invitation preferences */}
              <div
                className={cn(
                  "rounded-[3px] border border-line",
                  "bg-mist/40 p-4",
                )}
              >
                <Checkbox
                  id="sendInvite"
                  name="sendInvite"
                  defaultChecked
                  label="Send Invitation Email"
                />

                <p className="mt-2 pl-8 text-xs leading-relaxed text-steel">
                  Send an account activation link
                  to the registered exhibitor email address.
                </p>
              </div>

              {/* Submit action */}
              <div className="border-t border-line pt-5">
                <SubmitButton
                  pendingText="Creating Account…"
                  className={cn(
                    "h-auto min-h-11 w-full",
                    "whitespace-normal px-4 py-2.5",
                    "leading-snug",
                  )}
                >
                  <UserPlus
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />

                  Create Account
                </SubmitButton>
              </div>
            </ActionForm>
          </CardBody>
        </Card>

        {/* =========================================
            BULK IMPORT
            ========================================= */}

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <FileSpreadsheet
                  className="size-[18px] shrink-0 text-steel"
                  aria-hidden="true"
                />

                Bulk Import
              </span>
            }
            description="Import multiple exhibitors together. Rows are validated and checked for duplicates within the list and against existing accounts before creation."
          />

          <CardBody className="min-w-0">
            <ImportPanel />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
