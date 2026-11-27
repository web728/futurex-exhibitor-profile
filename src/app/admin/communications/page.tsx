import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { requireAdminPage } from "@/server/session";
import { listAnnouncements, listOutbox, outboxStats } from "@/server/services/announcements";
import { Company } from "@/server/models";
import { oid } from "@/server/actor";
import { processOutboxAction, retryOutboxAction, sendAnnouncementAction, sendReminderAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { Alert, Badge, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Table, Td, Textarea, Th, buttonVariants } from "@/components/ui";
import { MODULE_KEYS, MODULE_LABELS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";

export const metadata: Metadata = { title: "Communications" };
export const dynamic = "force-dynamic";

function Channels({ idPrefix }: { idPrefix: string }) {
  return (
    <fieldset className="flex flex-wrap gap-4 text-sm">
      <legend className="mb-1 text-sm font-semibold">Channels</legend>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" name="channels" value="in_app" defaultChecked className="accent-ink" id={`${idPrefix}-inapp`} /> In-App
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" name="channels" value="email" defaultChecked className="accent-ink" id={`${idPrefix}-email`} /> Email
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" name="channels" value="whatsapp" className="accent-ink" id={`${idPrefix}-wa`} /> WhatsApp (AI Sense – Pending)
      </label>
    </fieldset>
  );
}

function Audience({ companies, idPrefix }: { companies: { id: string; name: string }[]; idPrefix: string }) {
  return (
    <div className="space-y-2">
      <fieldset className="flex gap-4 text-sm">
        <legend className="mb-1 text-sm font-semibold">Audience</legend>
        <label className="flex items-center gap-1.5">
          <input type="radio" name="audience" value="all" defaultChecked className="accent-ink" /> All Active Exhibitors
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" name="audience" value="selected" className="accent-ink" /> Selected
        </label>
      </fieldset>
      <label htmlFor={`${idPrefix}-companies`} className="text-xs text-steel">
        Selected exhibitors (Ctrl/Cmd-click for several; used when “Selected” is chosen)
      </label>
      <select id={`${idPrefix}-companies`} name="companyIds" multiple className="h-32 w-full border border-[#b9b9b8] p-1 text-sm">
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export default async function CommunicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const [companies, announcements, stats, outbox] = await Promise.all([
    Company.find({ eventId: oid(actor.eventId), status: "active" }, { legalName: 1, displayName: 1 }).sort({ legalName: 1 }).lean(),
    listAnnouncements(actor, 20),
    outboxStats(actor),
    listOutbox(actor, { status: sp.status, page: Number(sp.page) || 1 }),
  ]);
  const list = companies.map((c) => ({ id: c._id.toString(), name: c.displayName || c.legalName }));
const emailMode =
  process.env.EMAIL_PROVIDER === "smtp"
    ? "SMTP / Nodemailer (live)"
    : process.env.EMAIL_PROVIDER === "local" ||
        !process.env.EMAIL_PROVIDER
      ? "Local adapter – messages are recorded as SIMULATED, nothing is sent"
      : "Email provider is not configured correctly";
  const waMode = process.env.WHATSAPP_PROVIDER === "aisense" ? "AI Sense – adapter pending API documentation (messages SKIPPED)" : process.env.WHATSAPP_PROVIDER === "disabled" ? "Disabled" : "Local adapter (simulated)";
  return (
    <>
      <PageHeader title="Communications" description="Announcements, reminders and the delivery log. Statuses are honest: “simulated” and “skipped” never mean delivered." />
      <Alert tone="info" className="mb-6" title="Delivery Configuration">
        Email: {emailMode}. WhatsApp: {waMode}.
      </Alert>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="New Announcement" />
          <CardBody>
            <ActionForm action={sendAnnouncementAction} confirm="Send this announcement?">
              <input type="hidden" name="requestId" value={randomUUID()} />
              <Field label="Title" htmlFor="a-title" required>
                <Input id="a-title" name="title" maxLength={150} />
              </Field>
              <Field label="Message" htmlFor="a-body" required>
                <Textarea id="a-body" name="body" rows={5} maxLength={5000} />
              </Field>
              <Field label="Category" htmlFor="a-cat" hint="Marketing messages skip exhibitors who opted out; operational messages are always delivered.">
                <Select id="a-cat" name="category" defaultValue="transactional">
                  <option value="transactional">Operational</option>
                  <option value="marketing">Marketing</option>
                </Select>
              </Field>
              <Audience companies={list} idPrefix="a" />
              <Channels idPrefix="a" />
              <SubmitButton>Send Announcement</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Form Reminder" description="Sent only to exhibitors for whom the form applies and is still pending." />
          <CardBody>
            <ActionForm action={sendReminderAction} confirm="Send reminders now?">
              <Field label="Form" htmlFor="r-mod" required>
                <Select id="r-mod" name="module">
                  {MODULE_KEYS.map((m) => (
                    <option key={m} value={m}>
                      {MODULE_LABELS[m]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Additional Note" htmlFor="r-note">
                <Textarea id="r-note" name="note" rows={2} />
              </Field>
              <Audience companies={list} idPrefix="r" />
              <Channels idPrefix="r" />
              <SubmitButton>Send Reminders</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Delivery Log"
          description={stats.map((s) => `${s.channel} ${s.status}: ${s.count}`).join(" · ") || "No messages yet"}
          actions={
            <ActionForm action={processOutboxAction} className="space-y-1">
              <SubmitButton size="sm" variant="outline">
                Process Queue Now
              </SubmitButton>
            </ActionForm>
          }
        />
        <CardBody className="p-0">
          <div className="flex flex-wrap gap-2 px-5 py-3 text-sm">
            {["", "pending", "sent", "simulated", "skipped", "failed"].map((s) => (
              <Link key={s} href={s ? `?status=${s}` : "?"} className={buttonVariants({ variant: (sp.status ?? "") === s ? "dark" : "outline", size: "sm" })}>
                {s || "All"}
              </Link>
            ))}
          </div>
          <Table>
            <thead>
              <tr>
                <Th>Queued</Th>
                <Th>Channel</Th>
                <Th>To</Th>
                <Th>Subject</Th>
                <Th>Status</Th>
                <Th>Detail</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {outbox.items.map((m) => (
                <tr key={m._id.toString()}>
                  <Td className="whitespace-nowrap">{formatIST(m.createdAt)}</Td>
                  <Td>{m.channel}</Td>
                  <Td className="max-w-48 truncate">{m.to}</Td>
                  <Td className="max-w-64 truncate">{m.subject || m.template}</Td>
                  <Td>
                    <Badge tone={m.status === "sent" ? "ok" : m.status === "failed" ? "bad" : m.status === "skipped" ? "warn" : m.status === "simulated" ? "info" : "neutral"}>{m.status}</Badge>
                  </Td>
                  <Td className="max-w-64 text-xs text-steel">
                    {m.attempts ? `${m.attempts} attempt(s). ` : ""}
                    {m.lastError}
                  </Td>
                  <Td>
                    {m.status === "failed" || m.status === "skipped" ? (
                      <ActionForm action={retryOutboxAction.bind(null, m._id.toString())} className="space-y-1">
                        <SubmitButton size="sm" variant="ghost">
                          Retry
                        </SubmitButton>
                      </ActionForm>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="px-5 py-3 text-xs text-steel">
            Showing {outbox.items.length} of {outbox.total}.{" "}
            {outbox.total > outbox.page * outbox.pageSize ? (
              <Link className="underline" href={`?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), page: String(outbox.page + 1) })}`}>
                Older
              </Link>
            ) : null}
          </p>
        </CardBody>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Sent Announcements and Reminders" />
        <CardBody className="p-0">
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Title</Th>
                <Th>Kind</Th>
                <Th>Category</Th>
                <Th>Recipients</Th>
                <Th>By</Th>
              </tr>
            </thead>
            <tbody>
              {announcements.map((a) => (
                <tr key={a._id.toString()}>
                  <Td className="whitespace-nowrap">{formatIST(a.createdAt)}</Td>
                  <Td>{a.title}</Td>
                  <Td>{a.kind}</Td>
                  <Td>{a.category}</Td>
                  <Td className="tabular">
                    {a.recipients}
                    {a.skippedOptOut ? ` (+${a.skippedOptOut} opted out)` : ""}
                  </Td>
                  <Td>{a.createdByName}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardBody>
      </Card>
    </>
  );
}
