
import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";

import {
  Megaphone,
  BellRing,
  Mail,
  Send,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";

import {
  listAnnouncements,
  listOutbox,
  outboxStats,
} from "@/server/services/announcements";

import { Company } from "@/server/models";
import { oid } from "@/server/actor";

import {
  processOutboxAction,
  retryOutboxAction,
  sendAnnouncementAction,
  sendReminderAction,
} from "@/app/actions/admin";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Table,
  Td,
  Textarea,
  Th,
  buttonVariants,
} from "@/components/ui";

import {
  MODULE_KEYS,
  MODULE_LABELS,
} from "@/lib/constants";

import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Communications",
};

export const dynamic = "force-dynamic";

const rowClass = cn(
  "transition-colors duration-150",
  "hover:bg-mist/40",
  "[&:last-child>td]:border-b-0",
);

const filters = [
  { value: "", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "processing", label: "Processing" },
  { value: "sent", label: "Accepted" },
  { value: "simulated", label: "Simulated" },
  { value: "skipped", label: "Skipped" },
  { value: "failed", label: "Failed" },
] as const;

// =========================================================
// DELIVERY STATUS
// =========================================================

function deliveryTone(status: string) {
  switch (status) {
    case "sent":
      return "ok" as const;

    case "failed":
      return "bad" as const;

    case "skipped":
      return "warn" as const;

    case "simulated":
      return "info" as const;

    case "pending":
      return "warn" as const;

    default:
      return "neutral" as const;
  }
}

// =========================================================
// CHANNEL SELECTION
// =========================================================

function Channels({
  idPrefix,
}: {
  idPrefix: string;
}) {
  const optionClass = cn(
    "flex min-h-10 min-w-0 cursor-pointer",
    "items-center gap-2.5",
    "rounded-[3px] border border-line",
    "bg-white px-3 py-2",
    "text-sm leading-snug",
    "transition-colors duration-150",
    "hover:border-steel hover:bg-mist/40",
    "has-checked:border-hazard",
    "has-checked:bg-hazard-soft/40",
  );

  const inputClass = cn(
    "size-4 shrink-0 cursor-pointer",
    "accent-ink",
  );

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2.5 text-sm font-semibold text-ink">
        Delivery Channels
      </legend>

      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        <label className={optionClass}>
          <input
            type="checkbox"
            name="channels"
            value="in_app"
            defaultChecked
            id={`${idPrefix}-inapp`}
            className={inputClass}
          />

          <span className="min-w-0">
            In-App
          </span>
        </label>

        <label className={optionClass}>
          <input
            type="checkbox"
            name="channels"
            value="email"
            defaultChecked
            id={`${idPrefix}-email`}
            className={inputClass}
          />

          <span className="min-w-0">
            Email
          </span>
        </label>

        <label
          className={cn(
            optionClass,
            "min-[400px]:col-span-2",
          )}
        >
          <input
            type="checkbox"
            name="channels"
            value="whatsapp"
            id={`${idPrefix}-wa`}
            className={inputClass}
          />

          <span className="min-w-0">
            WhatsApp
          </span>

          <Badge
            tone="neutral"
            className="ml-auto"
          >
            Pending
          </Badge>
        </label>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-steel">
        WhatsApp integration is pending AI Sense API
        documentation.
      </p>
    </fieldset>
  );
}

// =========================================================
// AUDIENCE SELECTION
// =========================================================

interface AudienceProps {
  companies: {
    id: string;
    name: string;
  }[];
  idPrefix: string;
}

function Audience({
  companies,
  idPrefix,
}: AudienceProps) {
  const optionClass = cn(
    "flex min-h-11 min-w-0 cursor-pointer",
    "items-center gap-2.5",
    "rounded-[3px] border border-line",
    "bg-white px-3 py-2.5",
    "text-sm font-medium leading-snug",
    "transition-colors duration-150",
    "hover:border-steel",
    "has-checked:border-hazard",
    "has-checked:bg-hazard-soft/40",
  );

  return (
    <div className="min-w-0 space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-2.5 text-sm font-semibold text-ink">
          Audience
        </legend>

        <div className="grid gap-2">
          <label className={optionClass}>
            <input
              type="radio"
              name="audience"
              value="all"
              defaultChecked
              id={`${idPrefix}-audience-all`}
              className="size-4 shrink-0 accent-ink"
            />

            <span className="min-w-0 flex-1">
              All Active Exhibitors
            </span>

            <span className="tabular shrink-0 text-xs text-steel">
              {companies.length}
            </span>
          </label>

          <label className={optionClass}>
            <input
              type="radio"
              name="audience"
              value="selected"
              id={`${idPrefix}-audience-selected`}
              className="size-4 shrink-0 accent-ink"
            />

            <span className="min-w-0">
              Selected Exhibitors
            </span>
          </label>
        </div>
      </fieldset>

      <Field
        label="Select Exhibitors"
        htmlFor={`${idPrefix}-companies`}
        hint="Used only when Selected Exhibitors is chosen. Use Ctrl/Cmd-click to select multiple exhibitors on desktop."
      >
        <select
          id={`${idPrefix}-companies`}
          name="companyIds"
          multiple
          aria-describedby={`${idPrefix}-companies-hint`}
          className={cn(
            "block h-36 w-full min-w-0",
            "rounded-[3px] border border-[#b9b9b8]",
            "bg-white p-2 text-base text-ink",
            "leading-relaxed sm:text-sm",
            "scrollbar-subtle",
            "transition-colors duration-150",
            "hover:border-steel",
            "focus:border-ink/70",
            "[&_option]:px-2 [&_option]:py-1.5",
          )}
        >
          {companies.length ? (
            companies.map((company) => (
              <option
                key={company.id}
                value={company.id}
              >
                {company.name}
              </option>
            ))
          ) : (
            <option disabled>
              No active exhibitors available
            </option>
          )}
        </select>
      </Field>
    </div>
  );
}

// =========================================================
// COMMUNICATIONS PAGE
// =========================================================

interface CommunicationsPageProps {
  searchParams: Promise<
    Record<string, string | undefined>
  >;
}

export default async function CommunicationsPage({
  searchParams,
}: CommunicationsPageProps) {
  const actor = await requireAdminPage();

  const sp = await searchParams;

  const requestedPage = Number(sp.page);

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage >= 1
      ? requestedPage
      : 1;

  const statusFilter =
    filters.find(
      (filter) => filter.value === sp.status,
    )?.value ?? "";

  const recipient = (typeof sp.recipient === "string" ? sp.recipient : "").trim().toLowerCase().slice(0, 254);
  const template = sp.template === "invite" || sp.template === "reset" ? sp.template : "";

  // Fetch independent operations concurrently.
  const [
    companies,
    announcements,
    stats,
    outbox,
  ] = await Promise.all([
    Company.find(
      {
        eventId: oid(actor.eventId),
        status: "active",
      },
      {
        legalName: 1,
        displayName: 1,
      },
    )
      .sort({
        legalName: 1,
      })
      .lean(),

    listAnnouncements(actor, 20),

    outboxStats(actor),

    listOutbox(actor, {
      status: statusFilter || undefined,
      recipient,
      template,
      page,
    }),
  ]);

  const list = companies.map((company) => ({
    id: company._id.toString(),
    name:
      company.displayName ||
      company.legalName,
  }));

  // Preserve SMTP / Nodemailer configuration.
  const smtpEnabled =
    process.env.EMAIL_PROVIDER === "smtp";

  const localEmail =
    !process.env.EMAIL_PROVIDER ||
    process.env.EMAIL_PROVIDER === "local";

  const emailMode = smtpEnabled
    ? "SMTP / Nodemailer"
    : localEmail
      ? "Local adapter"
      : "Configuration required";

  const emailDescription = smtpEnabled
    ? (process.env.OUTBOX_BACKGROUND_WORKER === "true"
      ? "SMTP configured. The persistent Node.js queue worker is enabled; check the delivery log for actual acceptance."
      : "SMTP configured. A scheduled queue drain or separate worker is required for pending messages and retries.")
    : localEmail
      ? "Messages are simulated. No real emails are sent."
      : "Check the configured email provider.";

  const waMode =
    process.env.WHATSAPP_PROVIDER === "aisense"
      ? "AI Sense – pending integration"
      : process.env.WHATSAPP_PROVIDER === "disabled"
        ? "Disabled"
        : "Local adapter";

  const waDescription =
    process.env.WHATSAPP_PROVIDER === "aisense"
      ? "Messages are skipped until API integration is available."
      : process.env.WHATSAPP_PROVIDER === "disabled"
        ? "WhatsApp delivery is disabled."
        : "Messages are recorded as simulated.";

  const totalPages = Math.max(
    1,
    Math.ceil(
      outbox.total / outbox.pageSize,
    ),
  );

  const firstItem = outbox.items.length
    ? (outbox.page - 1) *
        outbox.pageSize + 1
    : 0;

  const lastItem = outbox.items.length
    ? (outbox.page - 1) *
        outbox.pageSize +
      outbox.items.length
    : 0;

  function outboxHref(
    status: string,
    targetPage = 1,
  ) {
    const params = new URLSearchParams();
    if (recipient) params.set("recipient", recipient);
    if (template) params.set("template", template);

    if (status) {
      params.set("status", status);
    }

    if (targetPage > 1) {
      params.set("page", String(targetPage));
    }

    const query = params.toString();

    return query
      ? `/admin/communications?${query}#delivery-log`
      : "/admin/communications#delivery-log";
  }

  return (
    <div className="min-w-0">
      <PageHeader
        title="Communications"
        description="Send announcements and reminders, manage delivery channels and monitor message activity."
      />

      <div className="space-y-5 sm:space-y-6">

        {/* =============================================
            DELIVERY CONFIGURATION
            ============================================= */}

        <Card>
          <CardHeader
            title="Delivery Configuration"
            description="Current messaging providers and delivery modes."
          />

          <CardBody>
            <div className="grid gap-3 sm:grid-cols-2">
              {/* Email provider */}
              <div className="min-w-0 space-y-2.5 rounded-[3px] border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Mail
                      className="size-4 shrink-0 text-steel"
                      aria-hidden="true"
                    />

                    Email
                  </span>

                  <Badge
                    tone={
                      smtpEnabled
                        ? "ok"
                        : localEmail
                          ? "info"
                          : "warn"
                    }
                  >
                    {smtpEnabled
                      ? "SMTP"
                      : localEmail
                        ? "Simulated"
                        : "Not Ready"}
                  </Badge>
                </div>

                <p className="text-sm font-semibold leading-snug text-ink">
                  {emailMode}
                </p>

                <p className="text-xs leading-relaxed text-steel">
                  {emailDescription}
                </p>
              </div>

              {/* WhatsApp provider */}
              <div className="min-w-0 space-y-2.5 rounded-[3px] border border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    WhatsApp
                  </span>

                  <Badge tone="neutral">
                    {process.env.WHATSAPP_PROVIDER ===
                    "disabled"
                      ? "Disabled"
                      : process.env.WHATSAPP_PROVIDER ===
                          "aisense"
                        ? "Pending"
                        : "Simulated"}
                  </Badge>
                </div>

                <p className="text-sm font-semibold leading-snug text-ink">
                  {waMode}
                </p>

                <p className="text-xs leading-relaxed text-steel">
                  {waDescription}
                </p>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-steel">
              Sent means accepted by the configured
              provider. Simulated and skipped messages
              have not been delivered.
            </p>
          </CardBody>
        </Card>

        {/* =============================================
            ANNOUNCEMENTS AND REMINDERS
            ============================================= */}

        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2 xl:gap-6">

          {/* New announcement */}
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2.5">
                  <Megaphone
                    className="size-[18px] shrink-0 text-steel"
                    aria-hidden="true"
                  />

                  New Announcement
                </span>
              }
              description="Send an operational or marketing message to exhibitors."
            />

            <CardBody>
              <ActionForm
                action={sendAnnouncementAction}
                confirm="Send this announcement?"
                className="space-y-5"
              >
                <input
                  type="hidden"
                  name="requestId"
                  value={randomUUID()}
                />

                <Field
                  label="Title"
                  htmlFor="a-title"
                  required
                >
                  <Input
                    id="a-title"
                    name="title"
                    placeholder="Enter announcement title"
                    maxLength={150}
                    required
                  />
                </Field>

                <Field
                  label="Message"
                  htmlFor="a-body"
                  required
                >
                  <Textarea
                    id="a-body"
                    name="body"
                    rows={5}
                    maxLength={5000}
                    placeholder="Write your announcement..."
                    className="min-h-36"
                    required
                  />
                </Field>

                <Field
                  label="Category"
                  htmlFor="a-cat"
                  hint="Marketing messages exclude exhibitors who have opted out. Operational messages are not subject to marketing opt-out."
                >
                  <Select
                    id="a-cat"
                    name="category"
                    defaultValue="transactional"
                  >
                    <option value="transactional">
                      Operational
                    </option>

                    <option value="marketing">
                      Marketing
                    </option>
                  </Select>
                </Field>

                <div className="border-t border-line pt-5">
                  <Audience
                    companies={list}
                    idPrefix="a"
                  />
                </div>

                <div className="border-t border-line pt-5">
                  <Channels idPrefix="a" />
                </div>

                <div className="border-t border-line pt-5">
                  <SubmitButton
                    className={cn(
                      "h-auto min-h-11 w-full",
                      "whitespace-normal px-4 py-2.5",
                      "leading-snug sm:w-auto",
                    )}
                  >
                    <Send
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Send Announcement
                  </SubmitButton>
                </div>
              </ActionForm>
            </CardBody>
          </Card>

          {/* Form reminder */}
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2.5">
                  <BellRing
                    className="size-[18px] shrink-0 text-steel"
                    aria-hidden="true"
                  />

                  Form Reminder
                </span>
              }
              description="Remind exhibitors about applicable forms that are still pending."
            />

            <CardBody>
              <ActionForm
                action={sendReminderAction}
                confirm="Send reminders now?"
                className="space-y-5"
              >
                <Field
                  label="Form"
                  htmlFor="r-mod"
                  required
                >
                  <Select
                    id="r-mod"
                    name="module"
                    required
                  >
                    {MODULE_KEYS.map((module) => (
                      <option
                        key={module}
                        value={module}
                      >
                        {MODULE_LABELS[module]}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="Additional Note"
                  htmlFor="r-note"
                  hint="Optional message to include with the reminder."
                >
                  <Textarea
                    id="r-note"
                    name="note"
                    rows={3}
                    className="min-h-28"
                    placeholder="Add any relevant instructions..."
                  />
                </Field>

                <div className="border-t border-line pt-5">
                  <Audience
                    companies={list}
                    idPrefix="r"
                  />
                </div>

                <div className="border-t border-line pt-5">
                  <Channels idPrefix="r" />
                </div>

                <div className="border-t border-line pt-5">
                  <SubmitButton
                    className={cn(
                      "h-auto min-h-11 w-full",
                      "whitespace-normal px-4 py-2.5",
                      "leading-snug sm:w-auto",
                    )}
                  >
                    <Send
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Send Reminders
                  </SubmitButton>
                </div>
              </ActionForm>
            </CardBody>
          </Card>
        </div>

        {/* =============================================
            DELIVERY LOG
            ============================================= */}

        <section
          id="delivery-log"
          aria-label="Delivery log"
          className="min-w-0 scroll-mt-6"
        >
          <Card>
            <CardHeader
              title="Delivery Log"
              description="Monitor message status, delivery attempts and provider responses."
              actions={
                <ActionForm
                  action={processOutboxAction}
                  className="min-w-0"
                >
                  <SubmitButton
                    size="sm"
                    variant="outline"
                    className="h-auto min-h-9 whitespace-normal px-3 py-2 leading-snug"
                  >
                    <RefreshCw
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Process Queue
                  </SubmitButton>
                </ActionForm>
              }
            />

            <CardBody className="p-0 sm:p-0">

              {/* Delivery statistics */}
              {stats.length ? (
                <div className="flex flex-wrap gap-2 border-b border-line px-4 py-4 sm:px-5">
                  {stats.map((stat) => (
                    <Badge
                      key={`${stat.channel}-${stat.status}`}
                      tone={deliveryTone(stat.status)}
                      className="capitalize"
                    >
                      {String(
                        stat.channel,
                      ).replace(/_/g, " ")}{" "}
                      {stat.status === "sent" ? "accepted" : stat.status}:{" "}

                      <span className="tabular font-bold">
                        {stat.count}
                      </span>
                    </Badge>
                  ))}
                </div>
              ) : null}

              <form action="/admin/communications#delivery-log" method="get" className="grid min-w-0 gap-3 border-b border-line px-4 py-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] lg:items-end sm:px-5">
                {statusFilter ? <input type="hidden" name="status" value={statusFilter} /> : null}
                <Field label="Recipient email" htmlFor="delivery-recipient">
                  <Input id="delivery-recipient" name="recipient" type="email" defaultValue={recipient} placeholder="exhibitor@example.com" />
                </Field>
                <Field label="Email type" htmlFor="delivery-template">
                  <Select id="delivery-template" name="template" defaultValue={template}>
                    <option value="">All types</option><option value="invite">Invitation</option><option value="reset">Password reset</option>
                  </Select>
                </Field>
                <button type="submit" className={buttonVariants({ variant: "dark", size: "sm" })}>Search</button>
                <Link href="/admin/communications#delivery-log" className={buttonVariants({ variant: "outline", size: "sm" })}>Clear</Link>
              </form>
              {/* Status filters */}
              <nav
                aria-label="Delivery status filters"
                className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3.5 sm:px-5"
              >
                {filters.map((filter) => {
                  const selected =
                    statusFilter === filter.value;

                  return (
                    <Link
                      key={filter.value}
                      href={outboxHref(filter.value)}
                      prefetch={false}
                      aria-current={
                        selected
                          ? "page"
                          : undefined
                      }
                      className={cn(
                        buttonVariants({
                          variant: selected
                            ? "dark"
                            : "outline",
                          size: "sm",
                        }),
                        "min-h-9 px-3 text-xs",
                      )}
                    >
                      {filter.label}
                    </Link>
                  );
                })}
              </nav>

              {/* Delivery table */}
              {outbox.items.length ? (
                <Table
                  aria-label="Message delivery records"
                  className="min-w-[980px]"
                >
                  <thead>
                    <tr>
                      <Th className="min-w-[150px]">
                        Queued
                      </Th>

                      <Th>Channel</Th>

                      <Th className="min-w-[160px]">
                        Recipient
                      </Th>

                      <Th className="min-w-[180px]">
                        Subject
                      </Th>

                      <Th>Status</Th>

                      <Th className="min-w-[200px]">
                        Details
                      </Th>

                      <Th>Action</Th>
                    </tr>
                  </thead>

                  <tbody>
                    {outbox.items.map((message) => (
                      <tr
                        key={message._id.toString()}
                        className={rowClass}
                      >
                        <Td className="align-top">
                          <span className="tabular whitespace-nowrap text-xs leading-relaxed text-steel">
                            {formatIST(
                              message.createdAt,
                            )}
                          </span>
                        </Td>

                        <Td className="align-top">
                          <span className="text-xs font-medium capitalize">
                            {String(
                              message.channel,
                            ).replace(/_/g, " ")}
                          </span>
                        </Td>

                        <Td className="max-w-[240px] align-top">
                          <span className="break-all text-xs leading-relaxed">
                            {message.to}
                          </span>
                        </Td>

                        <Td className="max-w-[260px] align-top">
                          <span className="break-words text-xs font-medium leading-relaxed">
                            {message.subject ||
                              message.template}
                          </span>
                        </Td>

                        <Td className="align-top">
                          <Badge
                            tone={deliveryTone(
                              message.status,
                            )}
                            className="capitalize"
                          >
                            <span
                              className="size-1.5 shrink-0 rounded-full bg-current"
                              aria-hidden="true"
                            />

                            {message.status === "sent" ? "Accepted" : message.status}
                          </Badge>
                        </Td>

                        <Td className="max-w-[280px] align-top">
                          <div className="space-y-1.5">
                            {message.attempts ? (
                              <p className="tabular text-xs font-medium text-ink-2">
                                {message.attempts}{" "}
                                {message.attempts === 1
                                  ? "attempt"
                                  : "attempts"}
                              </p>
                            ) : null}

                            {message.providerMessageId ? <p className="break-all text-xs text-steel">Provider ID: {message.providerMessageId}</p> : null}
                            {message.status === "sent" && message.deliveredAt ? <p className="text-xs text-steel">Accepted: {formatIST(message.deliveredAt)}</p> : null}
                            {message.status === "pending" ? <p className="text-xs text-steel">Next attempt: {formatIST(message.nextAttemptAt)}</p> : null}
                            {message.lastError ? (
                              <details className="min-w-0">
                                <summary
                                  className={cn(
                                    "cursor-pointer",
                                    "text-xs font-medium",
                                    "text-steel underline",
                                    "underline-offset-4",
                                  )}
                                >
                                  View Response
                                </summary>

                                <p className="mt-2 break-words rounded-[3px] bg-mist p-2.5 text-xs leading-relaxed text-ink-2">
                                  {message.lastError}
                                </p>
                              </details>
                            ) : null}

                            {!message.attempts &&
                            !message.lastError ? (
                              <span className="text-xs text-steel">
                                —
                              </span>
                            ) : null}
                          </div>
                        </Td>

                        <Td className="align-top">
                          {(message.status === "failed" || message.status === "skipped") && /Account link expired, used or replaced|Visitor access was revoked or replaced/i.test(message.lastError ?? "") ? (
                            <span className="text-xs text-steel">Request a fresh link</span>
                          ) : message.status === "failed" || message.status === "skipped" ? (
                            <ActionForm
                              action={retryOutboxAction.bind(
                                null,
                                message._id.toString(),
                              )}
                              className="min-w-0"
                            >
                              <SubmitButton
                                size="sm"
                                variant="outline"
                                className="gap-1.5 px-2.5 text-xs"
                              >
                                <RefreshCw
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />

                                Retry
                              </SubmitButton>
                            </ActionForm>
                          ) : (
                            <span className="text-xs text-steel">
                              —
                            </span>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <div className="p-4 sm:p-5">
                  <EmptyState title="No delivery records">
                    {statusFilter
                      ? "No messages match the selected delivery status."
                      : "Message delivery activity will appear here."}
                  </EmptyState>
                </div>
              )}

              {/* Pagination */}
              <div className="flex flex-col items-start justify-between gap-3 border-t border-line px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                <div className="space-y-0.5">
                  <p className="tabular text-xs font-medium text-ink">
                    Showing {firstItem}–{lastItem} of{" "}
                    {outbox.total}
                  </p>

                  <p className="tabular text-xs text-steel">
                    Page {outbox.page} of {totalPages}
                  </p>
                </div>

                <nav
                  aria-label="Delivery log pagination"
                  className="flex flex-wrap items-center gap-2"
                >
                  {outbox.page > 1 ? (
                    <Link
                      href={outboxHref(
                        statusFilter,
                        outbox.page - 1,
                      )}
                      prefetch={false}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                    >
                      <ChevronLeft
                        className="size-4"
                        aria-hidden="true"
                      />

                      Newer
                    </Link>
                  ) : null}

                  {outbox.page < totalPages ? (
                    <Link
                      href={outboxHref(
                        statusFilter,
                        outbox.page + 1,
                      )}
                      prefetch={false}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                    >
                      Older

                      <ChevronRight
                        className="size-4"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : null}
                </nav>
              </div>
            </CardBody>
          </Card>
        </section>

        {/* =============================================
            ANNOUNCEMENT HISTORY
            ============================================= */}

        <Card>
          <CardHeader
            title="Sent Announcements and Reminders"
            description="Recent announcement and reminder activity. Individual delivery results are recorded in the Delivery Log."
            actions={
              <Badge tone="neutral">
                {announcements.length} records
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {announcements.length ? (
              <Table
                aria-label="Announcement history"
                className="min-w-[850px]"
              >
                <thead>
                  <tr>
                    <Th className="min-w-[150px]">
                      When
                    </Th>

                    <Th className="min-w-[180px]">
                      Title
                    </Th>

                    <Th>Kind</Th>

                    <Th>Category</Th>

                    <Th className="text-right">
                      Recipients
                    </Th>

                    <Th className="min-w-[130px]">
                      Sent By
                    </Th>
                  </tr>
                </thead>

                <tbody>
                  {announcements.map((announcement) => (
                    <tr
                      key={announcement._id.toString()}
                      className={rowClass}
                    >
                      <Td className="align-middle">
                        <span className="tabular whitespace-nowrap text-xs text-steel">
                          {formatIST(
                            announcement.createdAt,
                          )}
                        </span>
                      </Td>

                      <Td className="max-w-[280px] align-middle">
                        <span className="break-words font-semibold leading-relaxed">
                          {announcement.title}
                        </span>
                      </Td>

                      <Td className="align-middle">
                        <Badge
                          tone="neutral"
                          className="capitalize"
                        >
                          {String(
                            announcement.kind,
                          ).replace(/_/g, " ")}
                        </Badge>
                      </Td>

                      <Td className="align-middle">
                        <Badge
                          tone={
                            announcement.category ===
                            "marketing"
                              ? "info"
                              : "neutral"
                          }
                        >
                          {announcement.category ===
                          "transactional"
                            ? "Operational"
                            : announcement.category ===
                                "marketing"
                              ? "Marketing"
                              : announcement.category}
                        </Badge>
                      </Td>

                      <Td className="text-right align-middle">
                        <p className="tabular font-semibold">
                          {announcement.recipients}
                        </p>

                        {announcement.skippedOptOut ? (
                          <p className="mt-1 text-xs leading-relaxed text-steel">
                            {announcement.skippedOptOut}{" "}
                            opted out
                          </p>
                        ) : null}
                      </Td>

                      <Td className="align-middle">
                        <span className="break-words text-xs font-medium">
                          {announcement.createdByName}
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <div className="p-4 sm:p-5">
                <EmptyState title="No announcements yet">
                  Sent announcements and reminders
                  will appear here.
                </EmptyState>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
