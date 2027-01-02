import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { requireAdminPage } from "@/server/session";
import { getConfigForAdmin } from "@/server/services/config";
import { extendFormDeadlinesAction, updateDeadlinesAction, updateEventSettingsAction, updateListAction, updateRatesAction, updateShellBandsAction, updateTermsAction, updateVenueAction } from "@/app/actions/admin";
import { getCurrentEvent } from "@/server/services/event";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { ListEditor } from "@/components/admin/list-editor";
import { Alert, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Table, Td, Textarea, Th, buttonVariants } from "@/components/ui";
import { MODULE_KEYS, MODULE_LABELS, SCHEDULE_CATEGORIES, SCHEDULE_CATEGORY_LABELS, SERVICE_CATEGORIES, SERVICE_CATEGORY_LABELS } from "@/lib/constants";
import { paiseToFixed } from "@/lib/money";
import { formatIST, toISTDateInput, toISTLocalInput } from "@/lib/dates";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const saveClass = "h-auto min-h-10 max-w-full w-full whitespace-normal px-4 py-2 leading-snug sm:w-auto";
const saveRow = "col-span-full border-t border-line pt-4";
const sectionClass = "min-w-0 scroll-mt-24";

export default async function SettingsPage() {
  const actor = await requireAdminPage();
  const [cfg, event] = await Promise.all([getConfigForAdmin(actor), getCurrentEvent()]);
  const ro = actor.role !== "super_admin";
  const v = cfg.version;
  return (
    <div className="min-w-0">
      <PageHeader
        title="Settings"
        description={`Configuration version ${v} · last changed ${formatIST(cfg.updatedAt)}`}
        actions={
          <Link href="/admin/settings/catalogue" className={cn(buttonVariants({ variant: "outline" }), saveClass)}>
            Furniture catalogue
          </Link>
        }
      />
      {ro ? <Alert tone="info" className="mb-6" title="Read Only">Only the super admin can change configuration.</Alert> : null}
      <nav aria-label="Settings sections" className="mb-5 flex flex-wrap gap-2 rounded-[3px] border border-line bg-white p-3 shadow-panel sm:mb-6 sm:p-4">
        {[
          ["exhibition", "Exhibition"],
          ["rates", "Rates and Limits"],
          ["deadlines", "Deadlines"],
          ["shell", "Shell Allocations"],
          ["terms", "Terms"],
          ["venue", "Venue and Support"],
          ["contacts", "Contacts"],
          ["services", "Service Partners"],
          ["schedule", "Schedule"],
          ["faq", "FAQ"],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-auto min-h-9 whitespace-normal px-3 py-2 text-xs leading-snug")}>
            {label}
          </a>
        ))}
      </nav>
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <Card id="rates" className={sectionClass}>
          <CardHeader title="Rates, GST and Limits" description="Independent INR and USD rates. Blank USD rates are unavailable. New rates apply to future submissions; earlier revisions keep their snapshots." />
          <CardBody>
            <ActionForm action={updateRatesAction.bind(null, v)}>
              <fieldset disabled={ro} className="grid min-w-0 items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Field label="GST %" htmlFor="gstPercent">
                  <Input id="gstPercent" name="gstPercent" inputMode="decimal" defaultValue={String(cfg.gstBps / 100)} />
                </Field>
                <Field label="Single Phase (₹ per kW)" htmlFor="singlePhase">
                  <Input id="singlePhase" name="singlePhase" inputMode="decimal" defaultValue={paiseToFixed(cfg.power.singlePhasePaisePerKw)} />
                </Field>
                <Field label="Three Phase (₹ per kW)" htmlFor="threePhase">
                  <Input id="threePhase" name="threePhase" inputMode="decimal" defaultValue={paiseToFixed(cfg.power.threePhasePaisePerKw)} />
                </Field>
                <Field label="Refundable Deposit per Bare Stall (₹)" htmlFor="deposit">
                  <Input id="deposit" name="deposit" inputMode="decimal" defaultValue={paiseToFixed(cfg.depositPaise)} />
                </Field>
                <Field label="Single Phase (USD per kW)" htmlFor="singlePhaseUSD">
                  <Input id="singlePhaseUSD" name="singlePhaseUSD" inputMode="decimal" defaultValue={cfg.power.singlePhaseCentsPerKw == null ? "" : paiseToFixed(cfg.power.singlePhaseCentsPerKw)} />
                </Field>
                <Field label="Three Phase (USD per kW)" htmlFor="threePhaseUSD">
                  <Input id="threePhaseUSD" name="threePhaseUSD" inputMode="decimal" defaultValue={cfg.power.threePhaseCentsPerKw == null ? "" : paiseToFixed(cfg.power.threePhaseCentsPerKw)} />
                </Field>
                <Field label="Refundable Deposit (USD)" htmlFor="depositUSD">
                  <Input id="depositUSD" name="depositUSD" inputMode="decimal" defaultValue={cfg.depositCents == null ? "" : paiseToFixed(cfg.depositCents)} />
                </Field>
                <Field label="Indoor Bare Maximum Height (ft)" htmlFor="indoorMaxHeightFeet">
                  <Input id="indoorMaxHeightFeet" name="indoorMaxHeightFeet" inputMode="decimal" defaultValue={String(cfg.indoorMaxHeightFeet)} />
                </Field>
                <Field label="Maximum Limited Admins" htmlFor="maxLimitedAdmins">
                  <Input id="maxLimitedAdmins" name="maxLimitedAdmins" inputMode="numeric" defaultValue={String(cfg.maxLimitedAdmins)} />
                </Field>
                {!ro ? (
                  <div className={saveRow}>
                    <SubmitButton variant="dark" className={saveClass}>Save Rates</SubmitButton>
                  </div>
                ) : null}
              </fieldset>
            </ActionForm>
          </CardBody>
        </Card>

        <Card id="exhibition" className={sectionClass}>
          <CardHeader title="Exhibition" description="Dates and visitor timings shown across both portals, documents and reports (IST)." />
          <CardBody>
            <ActionForm action={updateEventSettingsAction.bind(null, v)}>
              <fieldset disabled={ro} className="grid min-w-0 items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Field label="Start Date" htmlFor="ev-start">
                  <Input id="ev-start" name="startDate" type="date" defaultValue={toISTDateInput(event.startDate)} />
                </Field>
                <Field label="End Date" htmlFor="ev-end">
                  <Input id="ev-end" name="endDate" type="date" defaultValue={toISTDateInput(event.endDate)} />
                </Field>
                <Field label="Visitor Opening" htmlFor="ev-open">
                  <Input id="ev-open" name="visitorOpen" type="time" defaultValue={cfg.visitorHours?.open ?? "11:00"} />
                </Field>
                <Field label="Visitor Closing" htmlFor="ev-close">
                  <Input id="ev-close" name="visitorClose" type="time" defaultValue={cfg.visitorHours?.close ?? "20:00"} />
                </Field>
                <Field label="Schedule Status" htmlFor="ev-status">
                  <Select id="ev-status" name="scheduleStatus" defaultValue={cfg.scheduleStatus ?? "provisional"}>
                    <option value="provisional">Provisional</option>
                    <option value="confirmed">Confirmed</option>
                  </Select>
                </Field>
                {!ro ? (
                  <div className={saveRow}>
                    <SubmitButton variant="dark" className={saveClass}>Save Exhibition</SubmitButton>
                  </div>
                ) : null}
              </fieldset>
            </ActionForm>
          </CardBody>
        </Card>

        <Card id="deadlines" className={sectionClass}>
          <CardHeader title="Form Deadlines (IST)" description="Forms lock for exhibitors after their deadline unless reopened individually. Leave empty for no deadline." />
          <CardBody>
            {!ro ? (
              <div className="mb-5 rounded border border-line bg-mist/40 p-4">
                <h3 className="font-semibold text-ink">Extend Deadlines for All Exhibitors</h3>
                <p className="mb-3 mt-1 text-sm text-steel">Choose a new date and time (IST). Earlier form deadlines will be extended, including expired deadlines. Later deadlines and forms without a deadline remain unchanged.</p>
                <ActionForm action={extendFormDeadlinesAction.bind(null, v)} confirm="Extend earlier form deadlines for every exhibitor? No emails will be sent automatically.">
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="New Deadline (IST)" htmlFor="bulk-deadline">
                      <Input id="bulk-deadline" name="deadline" type="datetime-local" required />
                    </Field>
                    <SubmitButton variant="dark">Extend All Earlier Deadlines</SubmitButton>
                  </div>
                </ActionForm>
              </div>
            ) : null}
            <ActionForm action={updateDeadlinesAction.bind(null, v)}>
              <fieldset disabled={ro} className="grid min-w-0 items-end gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {MODULE_KEYS.map((m) => (
                  <Field key={`${m}:${v}`} label={MODULE_LABELS[m]} htmlFor={`dl-${m}`}>
                    <Input id={`dl-${m}`} name={m} type="datetime-local" defaultValue={toISTLocalInput(cfg.deadlines?.[m] ?? null)} />
                  </Field>
                ))}
                {!ro ? (
                  <div className={saveRow}>
                    <SubmitButton variant="dark" className={saveClass}>Save Deadlines</SubmitButton>
                  </div>
                ) : null}
              </fieldset>
            </ActionForm>
          </CardBody>
        </Card>

        <Card id="shell" className={sectionClass}>
          <CardHeader title="Shell Scheme Allocations" description="Areas in m², inclusive. Stall sizes outside every band need an individual allocation. Mark unconfirmed bands as provisional." />
          <CardBody>
            <ActionForm action={updateShellBandsAction.bind(null, v)}>
              <input type="hidden" name="count" value={cfg.shellBands.length + 2} />
              <fieldset disabled={ro} className="min-w-0 space-y-4">
                <Table aria-label="Shell scheme allocations" className="min-w-[940px]">
                  <thead>
                    <tr>
                      {["Min m²", "Max m²", "Table", "Chair", "Spotlight", "Dustbin", "Socket", "Provisional", "Delete"].map((h) => (
                        <Th key={h}>{h}</Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...cfg.shellBands, null, null].map((b, i) => (
                      <tr key={i} className="transition-colors duration-150 hover:bg-mist/40">
                        {(["min", "max", "table", "chair", "spotlight", "dustbin", "socket"] as const).map((k) => (
                          <Td key={k}>
                            <label className="sr-only" htmlFor={`b${i}_${k}`}>
                              Band {i + 1} {k}
                            </label>
                            <Input
                              id={`b${i}_${k}`}
                              name={`b${i}_${k}`}
                              className="h-10 min-w-16 w-full tabular px-2 text-sm"
                              inputMode="decimal"
                              defaultValue={b ? String(k === "min" ? b.minArea : k === "max" ? b.maxArea : b[k]) : ""}
                            />
                          </Td>
                        ))}
                        <Td>
                          <input type="checkbox" name={`b${i}_provisional`} defaultChecked={!!b?.provisional} aria-label={`Band ${i + 1} provisional`} className="size-4 accent-ink" />
                        </Td>
                        <Td>{b ? <input type="checkbox" name={`b${i}_delete`} aria-label={`Delete band ${i + 1}`} className="size-4 accent-ink" /> : <span className="text-xs text-steel">new</span>}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {!ro ? <div className="border-t border-line pt-4"><SubmitButton variant="dark" className={saveClass}>Save Allocations</SubmitButton></div> : null}
              </fieldset>
            </ActionForm>
          </CardBody>
        </Card>

        <div id="terms" className="grid min-w-0 scroll-mt-24 items-start gap-5 sm:gap-6 2xl:grid-cols-2">
          {(["design", "general"] as const).map((key) => (
            <Card key={key}>
              <CardHeader title={key === "design" ? "Stall Design Declaration" : "Exhibitor Rules"} description={`Version ${cfg.terms[key].version} · Saving creates a new version; earlier declarations keep theirs. Placeholders: {{indoorMaxHeightFeet}}, {{depositINR}}.`} />
              <CardBody>
                <ActionForm action={updateTermsAction.bind(null, v, key)}>
                  <fieldset disabled={ro} className="min-w-0 space-y-4">
                    <Field label="Title" htmlFor={`t-${key}`}>
                      <Input id={`t-${key}`} name="title" defaultValue={cfg.terms[key].title} />
                    </Field>
                    <Field label="Text" htmlFor={`tb-${key}`}>
                      <Textarea id={`tb-${key}`} name="body" rows={14} className="min-h-64 leading-relaxed" defaultValue={cfg.terms[key].body} />
                    </Field>
                    {!ro ? <div className="border-t border-line pt-4"><SubmitButton variant="dark" className={saveClass}>Save New Version</SubmitButton></div> : null}
                  </fieldset>
                </ActionForm>
              </CardBody>
            </Card>
          ))}
        </div>

        <Card id="venue" className={sectionClass}>
          <CardHeader title="Venue and Support" />
          <CardBody>
            <ActionForm action={updateVenueAction.bind(null, v)}>
              <fieldset disabled={ro} className="grid min-w-0 items-end gap-4 sm:grid-cols-2">
                <Field label="Venue Map Link (https)" htmlFor="mapUrl">
                  <Input id="mapUrl" name="mapUrl" inputMode="url" defaultValue={cfg.map.url ?? ""} />
                </Field>
                <Field label="Support Email" htmlFor="supportEmail">
                  <Input id="supportEmail" name="supportEmail" inputMode="email" defaultValue={cfg.supportEmail ?? ""} />
                </Field>
                <Field label="Venue Notes" htmlFor="venueNotes" className="sm:col-span-2">
                  <Textarea id="venueNotes" name="venueNotes" rows={2} defaultValue={cfg.map.venueNotes} />
                </Field>
                <Field label="Event Tagline" htmlFor="tagline" className="sm:col-span-2" >
                  <Input id="tagline" name="tagline" defaultValue={cfg.branding.tagline} />
                </Field>
                {!ro ? (
                  <div className={saveRow}>
                    <SubmitButton variant="dark" className={saveClass}>Save Venue</SubmitButton>
                  </div>
                ) : null}
              </fieldset>
            </ActionForm>
          </CardBody>
        </Card>

        <Card id="contacts" className={sectionClass}>
          <CardHeader title="Organizer Contacts" description="Exhibitors see only entries that are both verified and published. Contacts from the 2025 manual were loaded as unpublished drafts." />
          <CardBody>
            <ListEditor
              disabled={ro}
              action={updateListAction.bind(null, v, "contacts")}
              addLabel="Add Contact"
              emptyItem={{ name: "", role: "", phone: "", email: "", verified: false, published: false }}
              initial={cfg.contacts.map((c) => ({ name: c.name, role: c.role, phone: c.phone, email: c.email, verified: c.verified, published: c.published }))}
              fields={[
                { key: "name", label: "Name", type: "text" },
                { key: "role", label: "Role", type: "text" },
                { key: "phone", label: "Phone", type: "text" },
                { key: "email", label: "Email", type: "text" },
                { key: "verified", label: "Verified", type: "checkbox" },
                { key: "published", label: "Published", type: "checkbox" },
              ]}
            />
          </CardBody>
        </Card>

        <Card id="services" className={sectionClass}>
          <CardHeader title="Service Partners" description="Edit logistics, courier / porter address and other service contacts. Verify before publishing." />
          <CardBody>
            <ListEditor
              disabled={ro}
              action={updateListAction.bind(null, v, "services")}
              addLabel="Add Service Partner"
              emptyItem={{ category: "fabrication", name: "", contactName: "", phone: "", email: "", address: "", website: "", notes: "", verified: false, published: false }}
              initial={cfg.services.map((s) => ({ category: s.category, name: s.name, contactName: s.contactName, phone: s.phone, email: s.email, address: s.address, website: s.website, notes: s.notes, verified: s.verified, published: s.published }))}
              fields={[
                { key: "category", label: "Category", type: "select", options: SERVICE_CATEGORIES.map((c) => ({ value: c, label: SERVICE_CATEGORY_LABELS[c] })) },
                { key: "name", label: "Company", type: "text" },
                { key: "contactName", label: "Contact Person", type: "text" },
                { key: "phone", label: "Phone", type: "text" },
                { key: "email", label: "Email", type: "text" },
                { key: "website", label: "Website (https)", type: "text" },
                { key: "address", label: "Address", type: "text", wide: true },
                { key: "notes", label: "Notes", type: "text", wide: true },
                { key: "verified", label: "Verified", type: "checkbox" },
                { key: "published", label: "Published", type: "checkbox" },
              ]}
            />
          </CardBody>
        </Card>

        <Card id="schedule" className={sectionClass}>
          <CardHeader title="Operational Schedule (IST)" description="Possession, machinery movement, fabrication, material entry and exit, exhibition and dismantling. Saved in chronological order." />
          <CardBody>
            <ListEditor
              disabled={ro}
              action={updateListAction.bind(null, v, "schedule")}
              addLabel="Add Schedule Item"
              emptyItem={{ label: "", category: "other", start: "", end: "", notes: "" }}
              initial={cfg.schedule.map((s) => ({ label: s.label, category: s.category ?? "other", start: toISTLocalInput(s.start), end: toISTLocalInput(s.end), notes: s.notes }))}
              fields={[
                { key: "label", label: "Activity", type: "text" },
                { key: "category", label: "Category", type: "select", options: SCHEDULE_CATEGORIES.filter((c) => c !== "deadline").map((c) => ({ value: c, label: SCHEDULE_CATEGORY_LABELS[c] })) },
                { key: "start", label: "From", type: "datetime" },
                { key: "end", label: "Until", type: "datetime" },
                { key: "notes", label: "Notes", type: "text", wide: true },
              ]}
            />
          </CardBody>
        </Card>

        <Card id="faq" className={sectionClass}>
          <CardHeader title="Frequently Asked Questions" />
          <CardBody>
            <ListEditor
              disabled={ro}
              action={updateListAction.bind(null, v, "faq")}
              addLabel="Add Question"
              emptyItem={{ question: "", answer: "", published: true }}
              initial={cfg.faq.map((f) => ({ question: f.question, answer: f.answer, published: f.published }))}
              fields={[
                { key: "question", label: "Question", type: "text", wide: true },
                { key: "answer", label: "Answer", type: "textarea" },
                { key: "published", label: "Published", type: "checkbox" },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
