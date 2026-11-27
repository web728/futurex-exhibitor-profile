import type { Metadata } from "next";
import { requireAdminPage } from "@/server/session";
import { createExhibitorAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { ImportPanel } from "@/components/admin/import-panel";
import { Card, CardBody, CardHeader, Checkbox, Field, Input, PageHeader, Select } from "@/components/ui";
import { SCHEMES, SCHEME_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Add Exhibitors" };
export const dynamic = "force-dynamic";

export default async function NewExhibitorPage() {
  await requireAdminPage();
  return (
    <>
      <PageHeader eyebrow="Exhibitors" title="Add Exhibitors" description="One shared login per company. No self-registration: the exhibitor receives a single-use invitation valid for 72 hours." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_1fr]">
        <Card>
          <CardHeader title="Single Exhibitor" />
          <CardBody>
            <ActionForm action={createExhibitorAction} resetOnSuccess>
              <Field label="Login Email" htmlFor="email" required>
                <Input id="email" name="email" type="email" required />
              </Field>
              <Field label="Company Name" htmlFor="companyName" hint="Optional – the exhibitor can enter it.">
                <Input id="companyName" name="companyName" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Contact Name" htmlFor="contactName">
                  <Input id="contactName" name="contactName" />
                </Field>
                <Field label="Phone" htmlFor="phone">
                  <Input id="phone" name="phone" type="tel" />
                </Field>
              </div>
              <fieldset className="grid grid-cols-2 gap-3 border border-line p-3">
                <legend className="px-1 text-xs font-bold uppercase">Stall (optional, all or none)</legend>
                <Field label="Stall Number" htmlFor="stallNumber">
                  <Input id="stallNumber" name="stallNumber" />
                </Field>
                <Field label="Hall" htmlFor="hall">
                  <Input id="hall" name="hall" />
                </Field>
                <Field label="Area (m²)" htmlFor="areaSqm">
                  <Input id="areaSqm" name="areaSqm" inputMode="decimal" />
                </Field>
                <Field label="Scheme" htmlFor="scheme">
                  <Select id="scheme" name="scheme" defaultValue="">
                    <option value="">—</option>
                    {SCHEMES.map((s) => (
                      <option key={s} value={s}>
                        {SCHEME_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </fieldset>
              <Checkbox id="sendInvite" name="sendInvite" defaultChecked label="Send Invitation Email" />
              <SubmitButton>Create Account</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Bulk Import" description="Rows are validated and de-duplicated (within the list and against existing accounts) before anything is created." />
          <CardBody>
            <ImportPanel />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
