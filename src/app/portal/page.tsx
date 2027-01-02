import { engagementEnabled } from "@/server/engagement-enabled";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireExhibitorPage } from "@/server/session";
import { Clearance } from "@/server/models";
import { requestPaymentAction } from "@/app/actions/department";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { oid } from "@/server/actor";
import { buildCompanyRows } from "@/server/services/dashboard";
import { getConfig, getCurrentEvent } from "@/server/services/event";
import { listNotifications } from "@/server/services/notify";
import { Alert, Badge, Card, CardBody, CardHeader, PageHeader, Progress, buttonVariants } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import { ExhibitionFacts } from "@/components/schedule-view";
import { MODULE_LABELS, MODULE_PATHS, SCHEME_LABELS } from "@/lib/constants";
import { formatIST, formatISTDate } from "@/lib/dates";
import { badgeCap } from "@/lib/calc";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const DONE = ["submitted", "approved", "not_required"];

export default async function PortalHome({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireExhibitorPage();
  const sp = await searchParams;
  const [rows, config, event, notes, clearance] = await Promise.all([
    buildCompanyRows(oid(actor.eventId), { _id: oid(actor.companyId!) }),
    getConfig(actor.eventId),
    getCurrentEvent(),
    listNotifications(actor.userId, 5),
    Clearance.findOne({ eventId: oid(actor.eventId), companyId: oid(actor.companyId!) }, { fullPayment: 1, paymentReview: 1 }).lean(),
  ]);
  const row = rows[0];
  if (!row) return <Alert tone="bad">Company not found.</Alert>;
  const { company, stall } = row;
  const applicable = row.modules.filter((m) => m.applicability !== "not_applicable");
  const pending = applicable.filter((m) => !DONE.includes(m.status) || m.awaitingApproval);
  const upcoming = applicable
    .filter((m) => m.deadline && !m.overdue && !DONE.includes(m.status))
    .sort((a, b) => a.deadline!.getTime() - b.deadline!.getTime())
    .slice(0, 4);
  return (
    <>
      <PageHeader title={company.displayName || company.legalName} />
      {engagementEnabled() && <div className="mb-6 grid gap-2 sm:grid-cols-2"><Link href="/portal/visitor-leads/scan" className="rounded-lg bg-amber-400 p-4 font-bold text-neutral-900">Scan Visitor <span className="block text-sm font-normal">Capture a visitor badge and save a lead.</span></Link><Link href="/portal/visitor-leads/leads" className="rounded-lg border bg-white p-4 font-bold">My Leads <span className="block text-sm font-normal">See saved visitors and download Excel.</span></Link></div>}
      {sp.pw ? <Alert tone="ok" className="mb-6" title="Password changed." /> : null}
      {!row.profileComplete || !stall ? (
        <Alert tone="warn" className="mb-6">
          <span className="flex flex-wrap gap-x-4 gap-y-1 font-semibold">
            {!row.profileComplete ? (
              <Link href="/portal/profile" className="underline">
                Complete Company Profile
              </Link>
            ) : null}
            {!stall ? (
              <Link href="/portal/stall" className="underline">
                Add Stall Details
              </Link>
            ) : null}
          </span>
        </Alert>
      ) : null}

      <Card className="mb-6">
        <CardBody>
          <ExhibitionFacts event={event} config={config} />
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader title="Courier / Porter" description="Sending exhibition materials? Get the courier address and contact number." actions={
          <Link href="/portal/services#courier-address" className={buttonVariants({ variant: "outline", size: "sm" })}>
            View Courier Address <ArrowRight className="size-4" aria-hidden />
          </Link>
        } />
      </Card>

      <Card className="mb-6">
        <CardHeader title="Payment Status" actions={<Badge tone={clearance?.fullPayment?.value ? "ok" : "warn"}>{row.clearance.paymentLabel}</Badge>}/>
        <CardBody>
          {!clearance?.fullPayment?.value && !["requested", "verified"].includes(clearance?.paymentReview?.status ?? "") && <ActionForm action={requestPaymentAction} confirm="Have you completed your payment? Request verification from Accounts Team.">
            {clearance?.paymentReview?.status === "not_received" && <p className="text-sm text-bad">{clearance.paymentReview.note}</p>}
            <p className="text-sm text-steel">Already paid? Ask Accounts Team to verify your payment.</p>
            <SubmitButton>I Have Paid — Request Verification</SubmitButton>
          </ActionForm>}
          {clearance?.fullPayment?.value && <p className="text-sm">Your payment has been approved.</p>}
          {row.clearance.paymentWithdrawn && <p className="text-sm text-bad">Your earlier payment approval was withdrawn. Please check the notification and request payment verification again if you have paid.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone={row.clearance.possessionApproved ? "ok" : "warn"}>{row.clearance.possessionApproved ? "Possession approved" : "Possession pending"}</Badge>
            <Badge tone={row.clearance.bonafide ? "ok" : "warn"}>{row.clearance.bonafide ? "Bonafide issued" : "Bonafide pending"}</Badge>
            <Badge tone={row.clearance.exitReleased ? "ok" : "warn"}>{row.clearance.exitReleased ? "Exit released" : "Exit pending"}</Badge>
            <Badge tone={row.clearance.allCleared ? "ok" : "warn"}>{row.clearance.allCleared ? "All clearances complete" : "Clearances pending"}</Badge>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Forms & Profile Completion" />
          <CardBody className="space-y-2">
            <Progress value={row.progress} label="Form and profile completion" />
            <p className="text-sm text-steel">
              {row.doneCount} of {row.applicableCount} forms complete
              {row.overdueCount ? <span className="font-semibold text-bad"> · {row.overdueCount} overdue</span> : null}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Stall" actions={stall ? <Link href="/portal/stall" className="text-xs font-semibold underline">View</Link> : null} />
          <CardBody className="text-sm">
            {stall ? (
              <>
                <p className="font-display text-2xl">
                  {stall.hall} · {stall.stallNumber}
                </p>
                <p className="text-steel">
                  {stall.areaSqm} m² · {SCHEME_LABELS[stall.scheme]} · {badgeCap(stall.areaSqm, stall.badgeOverride)} badges
                </p>
                {row.duplicateStall ? <Badge tone="warn">Under Review</Badge> : null}
              </>
            ) : (
              <p className="text-steel">Not added</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Upcoming Deadlines" actions={<Link href="/portal/schedule" className="text-xs font-semibold underline">Schedule</Link>} />
          <CardBody className="p-0">
            {upcoming.length ? (
              <ul className="divide-y divide-line text-sm">
                {upcoming.map((m) => (
                  <li key={m.module} className="flex items-baseline justify-between gap-3 px-5 py-2">
                    <Link href={`/portal/${MODULE_PATHS[m.module]}`} className="font-semibold hover:underline">
                      {MODULE_LABELS[m.module]}
                    </Link>
                    <span className="whitespace-nowrap text-xs text-steel">{formatISTDate(m.deadline)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-3 text-sm text-steel">{pending.length ? "No upcoming deadlines." : "All forms complete."}</p>
            )}
          </CardBody>
        </Card>
      </div>

      <h2 className="mt-8 text-sm font-bold uppercase tracking-[0.14em] text-ink-2">Forms</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {applicable.map((m) => (
          <li key={m.module}>
            <Link href={`/portal/${MODULE_PATHS[m.module]}`} className={cn("group flex h-full flex-col gap-2 border border-line bg-white p-4 hover:border-ink", m.overdue && "border-l-4 border-l-bad")}>
              <span className="flex items-start justify-between gap-2">
                <span className="font-semibold leading-snug">{MODULE_LABELS[m.module]}</span>
                <ArrowRight className="size-4 shrink-0 text-steel group-hover:text-ink" aria-hidden />
              </span>
              <StatusBadge status={m.status} applicability={m.applicability} overdue={m.overdue} awaitingApproval={m.awaitingApproval} />
              {m.deadline ? <span className="mt-auto text-xs text-steel">Due {formatISTDate(m.deadline)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>

      <Card className="mt-8">
        <CardHeader
          title="Announcements"
          actions={
            <Link href="/portal/notifications" className={buttonVariants({ variant: "outline", size: "sm" })}>
              View All
            </Link>
          }
        />
        <CardBody className="p-0">
          {notes.length ? (
            <ul className="divide-y divide-line">
              {notes.map((n) => (
                <li key={n._id.toString()} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3 text-sm">
                  <span className={n.readAt ? "" : "font-bold"}>{n.title}</span>
                  <span className="text-xs text-steel">{formatIST(n.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-steel">No announcements yet.</p>
          )}
        </CardBody>
      </Card>
    </>
  );
}
